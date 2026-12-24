import type { Db, Queryable } from './db.ts';
import { HttpError } from './http.ts';
import { MAX_ORDER_PAISE, priceOrder } from './pricing.ts';

export type Checkout = {
  requestId: string;
  items: { productId: number; quantity: number }[];
  discountCode?: string;
  paymentMethod: 'cod' | 'online';
  shownTotalPaise?: number;
  shipping: { name: string; phone: string; address: string; city: string; pincode: string };
};

/** The statuses an order may move to from its current one. */
export const NEXT_STATUS: Record<string, string[]> = {
  placed: ['confirmed', 'cancelled'],
  confirmed: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
};

/** Looks up an active code and checks it applies to this subtotal. */
export async function findDiscount(q: Queryable, code: string, subtotal: number) {
  const [row] = await q.query('SELECT * FROM discount_codes WHERE code = $1 AND active', [code.toUpperCase()]);
  if (!row) throw new HttpError(400, 'That discount code is not valid');
  if (subtotal < row.min_subtotal_paise) {
    throw new HttpError(400, `This code needs an order of at least ₹${row.min_subtotal_paise / 100}`);
  }
  return { code: row.code as string, percent: row.percent as number };
}

export async function placeOrder(db: Db, userId: number, checkout: Checkout): Promise<number> {
  const existing = () =>
    db.query('SELECT id FROM orders WHERE user_id = $1 AND request_id = $2', [userId, checkout.requestId]);
  const [repeat] = await existing();
  if (repeat) return repeat.id;

  // The same product listed twice counts as one line.
  const quantities = new Map<number, number>();
  for (const item of checkout.items) {
    quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity);
  }

  try {
    return await db.tx(async (q) => {
      const lines = [];
      // A fixed order of updates avoids two checkouts deadlocking each other.
      for (const [productId, quantity] of [...quantities].sort((a, b) => a[0] - b[0])) {
        // Checking and reducing stock in one statement stops two buyers taking the last item.
        const [product] = await q.query(
          `UPDATE products SET stock = stock - $2 WHERE id = $1 AND active AND stock >= $2
           RETURNING id, name, price_paise`,
          [productId, quantity],
        );
        if (!product) throw new HttpError(409, 'An item in your cart is unavailable or short of stock');
        lines.push({ productId, name: product.name, unitPricePaise: product.price_paise, quantity });
      }

      const subtotal = priceOrder(lines).subtotal;
      if (subtotal > MAX_ORDER_PAISE) throw new HttpError(400, 'This order is too large. The limit is ₹1 crore per order');
      const discount = checkout.discountCode ? await findDiscount(q, checkout.discountCode, subtotal) : undefined;
      const price = priceOrder(lines, discount?.percent);

      // The total from the browser is only compared, never saved: if a price changed, the customer must see it first.
      if (checkout.shownTotalPaise !== undefined && checkout.shownTotalPaise !== price.total) {
        throw new HttpError(409, 'Prices have changed. Please check the new total and order again');
      }

      const s = checkout.shipping;
      const [order] = await q.query(
        `INSERT INTO orders (user_id, request_id, ship_name, ship_phone, ship_address, ship_city,
           ship_pincode, subtotal_paise, discount_paise, total_paise, discount_code, payment_method)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
        [userId, checkout.requestId, s.name, s.phone, s.address, s.city, s.pincode,
          price.subtotal, price.discount, price.total, discount?.code ?? null, checkout.paymentMethod],
      );
      for (const line of lines) {
        await q.query(
          `INSERT INTO order_items (order_id, product_id, product_name, unit_price_paise, quantity)
           VALUES ($1, $2, $3, $4, $5)`,
          [order.id, line.productId, line.name, line.unitPricePaise, line.quantity],
        );
      }
      await q.query("INSERT INTO order_events (order_id, status) VALUES ($1, 'placed')", [order.id]);
      return order.id as number;
    });
  } catch (error: any) {
    // Two identical requests arrived together: the loser was rolled back, so return the winner.
    const [winner] = await existing();
    if (winner) return winner.id;
    throw error;
  }
}

export async function changeStatus(db: Db, orderId: number, status: string): Promise<void> {
  await db.tx(async (q) => {
    // FOR UPDATE makes a second change wait, so stock cannot be returned twice.
    const [order] = await q.query(
      'SELECT status, payment_method, payment_status FROM orders WHERE id = $1 FOR UPDATE',
      [orderId],
    );
    if (!order) throw new HttpError(404, 'Order not found');
    if (!NEXT_STATUS[order.status].includes(status)) {
      throw new HttpError(409, `An order that is ${order.status} cannot become ${status}`);
    }
    if (status !== 'cancelled' && order.payment_method === 'online' && order.payment_status !== 'paid') {
      throw new HttpError(409, 'This order has not been paid yet');
    }
    await q.query('UPDATE orders SET status = $2 WHERE id = $1', [orderId, status]);
    await q.query('INSERT INTO order_events (order_id, status) VALUES ($1, $2)', [orderId, status]);
    if (status === 'cancelled') {
      await q.query(
        `UPDATE products p SET stock = p.stock + i.quantity FROM order_items i
         WHERE i.order_id = $1 AND i.product_id = p.id`,
        [orderId],
      );
    }
  });
}

/** Orders with their lines and timeline. Pass a userId to limit them to one customer. */
export async function listOrders(db: Db, userId?: number) {
  const where = userId === undefined ? '' : 'WHERE o.user_id = $1';
  const params = userId === undefined ? [] : [userId];
  const orders = await db.query(
    `SELECT o.id, o.status, o.created_at AS "createdAt", o.subtotal_paise AS "subtotalPaise",
       o.discount_paise AS "discountPaise", o.total_paise AS "totalPaise", o.discount_code AS "discountCode",
       o.ship_name AS "shipName", o.ship_phone AS "shipPhone", o.ship_address AS "shipAddress",
       o.ship_city AS "shipCity", o.ship_pincode AS "shipPincode", o.payment_method AS "paymentMethod",
       o.payment_status AS "paymentStatus", u.email
     FROM orders o JOIN users u ON u.id = o.user_id ${where} ORDER BY o.id DESC`,
    params,
  );
  const items = await db.query(
    `SELECT i.order_id AS "orderId", i.product_name AS name, i.unit_price_paise AS "unitPricePaise", i.quantity
     FROM order_items i JOIN orders o ON o.id = i.order_id ${where} ORDER BY i.id`,
    params,
  );
  const events = await db.query(
    `SELECT e.order_id AS "orderId", e.status, e.created_at AS "createdAt"
     FROM order_events e JOIN orders o ON o.id = e.order_id ${where} ORDER BY e.id`,
    params,
  );
  return orders.map((order) => ({
    ...order,
    items: items.filter((item) => item.orderId === order.id),
    events: events.filter((event) => event.orderId === order.id),
    nextStatus: NEXT_STATUS[order.status],
  }));
}
