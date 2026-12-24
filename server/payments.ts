// Razorpay test-mode payments. The secret stays on the server.
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Db } from './db.ts';
import { HttpError } from './http.ts';

export type Gateway = {
  keyId: string;
  secret: string;
  /** Registers the amount with the gateway and returns its order id. */
  createOrder(amountPaise: number, receipt: string): Promise<string>;
};

/** Returns nothing unless test keys are set, so the store then offers cash on delivery only. */
export function razorpay(keyId?: string, secret?: string): Gateway | undefined {
  if (!keyId || !secret) return undefined;
  if (!keyId.startsWith('rzp_test_')) throw new Error('This demo only accepts Razorpay test keys (rzp_test_...)');
  return {
    keyId,
    secret,
    async createOrder(amount, receipt) {
      const res = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          authorization: `Basic ${Buffer.from(`${keyId}:${secret}`).toString('base64')}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ amount, currency: 'INR', receipt }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        console.error('Razorpay order failed:', res.status, await res.text());
        throw new HttpError(502, 'The payment service is not available. Please try again.');
      }
      return ((await res.json()) as { id: string }).id;
    },
  };
}

async function unpaidOrder(db: Db, userId: number, orderId: number) {
  // The user id is part of the query, so nobody can pay or read another person's order.
  const [order] = await db.query(
    `SELECT id, total_paise, gateway_order_id FROM orders
     WHERE id = $1 AND user_id = $2 AND payment_method = 'online' AND payment_status = 'pending'
       AND status <> 'cancelled'`,
    [orderId, userId],
  );
  if (!order) throw new HttpError(404, 'There is no payment due for this order');
  return order;
}

export async function startPayment(db: Db, gateway: Gateway, userId: number, orderId: number) {
  const order = await unpaidOrder(db, userId, orderId);
  let gatewayOrderId: string = order.gateway_order_id;
  if (!gatewayOrderId) {
    // The amount comes from the saved order, never from the browser.
    gatewayOrderId = await gateway.createOrder(order.total_paise, `order_${order.id}`);
    await db.query('UPDATE orders SET gateway_order_id = $2 WHERE id = $1', [order.id, gatewayOrderId]);
  }
  return { keyId: gateway.keyId, gatewayOrderId, amountPaise: order.total_paise as number };
}

/** Marks an order paid only if the gateway's signature matches. */
export async function confirmPayment(
  db: Db, gateway: Gateway, userId: number, orderId: number, paymentId: string, signature: string,
) {
  const order = await unpaidOrder(db, userId, orderId);
  const expected = createHmac('sha256', gateway.secret).update(`${order.gateway_order_id}|${paymentId}`).digest();
  const received = Buffer.from(signature, 'hex');
  if (!order.gateway_order_id || received.length !== expected.length || !timingSafeEqual(received, expected)) {
    throw new HttpError(400, 'Payment could not be verified');
  }
  await db.query("UPDATE orders SET payment_status = 'paid', payment_id = $2 WHERE id = $1", [order.id, paymentId]);
}
