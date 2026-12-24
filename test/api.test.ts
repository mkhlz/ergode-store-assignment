import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { createApp } from '../server/app.ts';
import { openDb, type Db } from '../server/db.ts';
import type { Gateway } from '../server/payments.ts';
import { priceOrder } from '../server/pricing.ts';
import { seed } from '../server/seed.ts';

// Stands in for Razorpay, so no network or keys are needed.
const fakeGateway: Gateway = {
  keyId: 'rzp_test_fake',
  secret: 'fake-secret',
  createOrder: async (_amount, receipt) => `gw_${receipt}`,
};
let db: Db;
let base: string;
let close: () => void;

before(async () => {
  // In-memory Postgres, fresh for every run. TEST_DATABASE_URL (an empty database) tests a real server instead.
  db = await openDb(process.env.TEST_DATABASE_URL);
  await seed(db, { email: 'admin@test.local', password: 'admin-password-1' });
  const server = createApp(db, fakeGateway).listen(0);
  base = `http://localhost:${(server.address() as { port: number }).port}/api`;
  close = () => server.close();
});
after(async () => {
  close();
  await db.close();
});

/** A tiny browser: remembers its own session cookie. */
function client() {
  let cookie = '';
  return async (method: string, path: string, body?: unknown) => {
    const res = await fetch(base + path, {
      method,
      headers: { cookie, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie;
    return { status: res.status, body: (await res.json()) as any };
  };
}

async function customer() {
  const call = client();
  await call('POST', '/register', { name: 'Test Buyer', email: `${randomUUID()}@test.local`, password: 'password123' });
  return call;
}
async function admin() {
  const call = client();
  await call('POST', '/login', { email: 'admin@test.local', password: 'admin-password-1' });
  return call;
}
const shipping = { name: 'Test Buyer', phone: '9000000000', address: '1 Sample Street', city: 'Mumbai', pincode: '400001' };
const order = (items: object[], extra: object = {}) => ({ requestId: randomUUID(), items, shipping, ...extra });
const stockOf = async (id: number) => (await db.query('SELECT stock FROM products WHERE id = $1', [id]))[0].stock;

test('totals are exact whole paise', () => {
  assert.deepEqual(priceOrder([{ unitPricePaise: 34900, quantity: 3 }], 10), { subtotal: 104700, discount: 10470, total: 94230 });
  assert.equal(priceOrder([{ unitPricePaise: 99, quantity: 1 }], 10).discount, 9);
});

test('search and category filter', async () => {
  const call = client();
  assert.equal((await call('GET', '/products?q=mug')).body.products.length, 1);
  assert.equal((await call('GET', '/products?category=Sports')).body.products.length, 2);
  assert.equal((await call('GET', '/products?q=%25')).body.products.length, 0);
});

test('checkout creates an order with its lines and ignores prices sent by the client', async () => {
  const call = await customer();
  const before = await stockOf(1);
  const res = await call('POST', '/orders', order([{ productId: 1, quantity: 2, price: 1 }], { totalPaise: 1 }));
  assert.equal(res.status, 201);
  const [saved] = (await call('GET', '/orders')).body.orders;
  assert.equal(saved.totalPaise, 139800);
  assert.equal(saved.items[0].quantity, 2);
  assert.equal(await stockOf(1), before - 2);
});

test('bad quantities, unknown products and bad details are rejected', async () => {
  const call = await customer();
  for (const quantity of [0, -1, 1.5, 21]) {
    assert.equal((await call('POST', '/orders', order([{ productId: 1, quantity }]))).status, 400);
  }
  assert.equal((await call('POST', '/orders', order([{ productId: 999, quantity: 1 }]))).status, 409);
  assert.equal((await call('POST', '/orders', order([]))).status, 400);
  const bad = order([{ productId: 1, quantity: 1 }], { shipping: { ...shipping, phone: '123' } });
  assert.equal((await call('POST', '/orders', bad)).status, 400);
});

test('the limit per product holds when its quantity is split over lines', async () => {
  const call = await customer();
  const before = await stockOf(1);
  const split = (a: number, b: number) =>
    call('POST', '/orders', order([{ productId: 1, quantity: a }, { productId: 1, quantity: b }]));
  assert.equal((await split(20, 1)).status, 400);
  assert.equal(await stockOf(1), before);
  assert.equal((await split(2, 3)).status, 201);
  assert.equal((await call('GET', '/orders')).body.orders[0].items[0].quantity, 5);
  assert.equal(await stockOf(1), before - 5);
});

test('an order is refused when the total shown to the customer is out of date', async () => {
  const call = await customer();
  const before = await stockOf(2);
  const [{ price_paise: price }] = await db.query('SELECT price_paise FROM products WHERE id = 2');
  const buy = (shownTotalPaise: number) => call('POST', '/orders', order([{ productId: 2, quantity: 1 }], { shownTotalPaise }));
  assert.equal((await buy(price - 100)).status, 409);
  assert.equal(await stockOf(2), before);
  assert.equal((await buy(price)).status, 201);
});

test('a failed checkout changes no stock', async () => {
  const call = await customer();
  const before = await stockOf(2);
  const res = await call('POST', '/orders', order([{ productId: 2, quantity: 1 }, { productId: 8, quantity: 20 }]));
  assert.equal(res.status, 409);
  assert.equal(await stockOf(2), before);
});

test('sending the same checkout twice makes one order', async () => {
  const call = await customer();
  const body = order([{ productId: 3, quantity: 1 }]);
  const [a, b] = await Promise.all([call('POST', '/orders', body), call('POST', '/orders', body)]);
  assert.equal(a.body.orderId, b.body.orderId);
  assert.equal((await call('GET', '/orders')).body.orders.length, 1);
});

test('the last items cannot be sold twice', async () => {
  const [a, b] = [await customer(), await customer()];
  const results = await Promise.all([a, b].map((call) => call('POST', '/orders', order([{ productId: 8, quantity: 2 }]))));
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  assert.equal(await stockOf(8), 1);
});

test('discount codes are checked and applied on the server', async () => {
  const call = await customer();
  const small = order([{ productId: 5, quantity: 1 }], { discountCode: 'WELCOME10' });
  assert.equal((await call('POST', '/orders', small)).status, 400);
  const ok = order([{ productId: 6, quantity: 1 }], { discountCode: 'welcome10' });
  assert.equal((await call('POST', '/orders', ok)).status, 201);
  assert.equal((await call('GET', '/orders')).body.orders[0].totalPaise, 116910);
});

test('admin routes are closed to visitors and customers', async () => {
  const buyer = await customer();
  for (const [method, path] of [['GET', '/admin/products'], ['POST', '/admin/products'], ['GET', '/admin/orders'], ['PATCH', '/admin/orders/1']]) {
    assert.equal((await client()(method, path, method === 'GET' ? undefined : {})).status, 401);
    assert.equal((await buyer(method, path, method === 'GET' ? undefined : {})).status, 403);
  }
});

test('registering cannot grant the admin role', async () => {
  const res = await client()('POST', '/register', { name: 'Sneaky', email: 'sneaky@test.local', password: 'password123', role: 'admin' });
  assert.equal(res.body.user.role, 'customer');
});

test('customers see only their own orders', async () => {
  const a = await customer();
  await a('POST', '/orders', order([{ productId: 1, quantity: 1 }]));
  const b = await customer();
  assert.equal((await b('GET', '/orders')).body.orders.length, 0);
});

test('signing out ends the session', async () => {
  const call = await customer();
  await call('POST', '/logout', {});
  assert.equal((await call('GET', '/orders')).status, 401);
});

test('requests that are not JSON are refused', async () => {
  const res = await fetch(`${base}/logout`, { method: 'POST', body: 'a=1', headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  assert.equal(res.status, 415);
});

test('admin manages products; a deactivated one leaves the shop and cannot be bought', async () => {
  const boss = await admin();
  const input = { name: 'Test Item', description: 'A test product', category: 'Home', pricePaise: 100, stock: 5, imageUrl: '/images/lamp.jpg', active: true };
  const created = await boss('POST', '/admin/products', input);
  assert.equal(created.status, 201);
  const { id } = created.body.product;
  assert.equal((await boss('POST', '/admin/products', { ...input, pricePaise: -5 })).status, 400);
  const listed = await boss('PUT', `/admin/products/${id}`, { ...input, mrpPaise: 200, rating: 5 });
  assert.equal(listed.body.product.mrpPaise, 200);
  assert.equal(listed.body.product.rating, null, 'ratings cannot be set through the API');
  assert.equal((await boss('PUT', `/admin/products/${id}`, { ...input, mrpPaise: 100 })).status, 400);
  await boss('PUT', `/admin/products/${id}`, { ...input, active: false });
  assert.equal((await boss('GET', `/products/${id}`)).status, 404);
  const buyer = await customer();
  assert.equal((await buyer('POST', '/orders', order([{ productId: id, quantity: 1 }]))).status, 409);
});

test('order status follows the allowed steps and cancelling returns stock once', async () => {
  const buyer = await customer();
  const before = await stockOf(4);
  const { orderId } = (await buyer('POST', '/orders', order([{ productId: 4, quantity: 3 }]))).body;
  const boss = await admin();
  assert.equal((await boss('PATCH', `/admin/orders/${orderId}`, { status: 'delivered' })).status, 409);
  assert.equal((await boss('PATCH', `/admin/orders/${orderId}`, { status: 'cancelled' })).status, 200);
  assert.equal((await boss('PATCH', `/admin/orders/${orderId}`, { status: 'cancelled' })).status, 409);
  assert.equal(await stockOf(4), before);
  const [saved] = (await buyer('GET', '/orders')).body.orders;
  assert.deepEqual(saved.events.map((e: any) => e.status), ['placed', 'cancelled']);
});

test('online orders are paid only with a valid signature, and cannot ship unpaid', async () => {
  const call = await customer();
  const boss = await admin();
  const { orderId } = (await call('POST', '/orders', order([{ productId: 2, quantity: 1 }], { paymentMethod: 'online' }))).body;
  assert.equal((await boss('PATCH', `/admin/orders/${orderId}`, { status: 'confirmed' })).status, 409);
  const pay = (await call('POST', `/orders/${orderId}/pay`, {})).body;
  assert.equal(pay.amountPaise, 34900);
  assert.equal((await (await customer())('POST', `/orders/${orderId}/pay`, {})).status, 404);
  const forged = { paymentId: 'pay_1', signature: '0'.repeat(64) };
  assert.equal((await call('POST', `/orders/${orderId}/verify`, forged)).status, 400);
  const signature = createHmac('sha256', fakeGateway.secret).update(`${pay.gatewayOrderId}|pay_1`).digest('hex');
  assert.equal((await call('POST', `/orders/${orderId}/verify`, { paymentId: 'pay_1', signature })).status, 200);
  assert.equal((await call('GET', '/orders')).body.orders[0].paymentStatus, 'paid');
  assert.equal((await boss('PATCH', `/admin/orders/${orderId}`, { status: 'confirmed' })).status, 200);
});

test('admin manages discount codes and sees low stock; customers cannot', async () => {
  const boss = await admin();
  const code = { code: 'festive20', percent: 20, minSubtotalPaise: 0 };
  assert.equal((await (await customer())('POST', '/admin/discounts', code)).status, 403);
  assert.equal((await boss('POST', '/admin/discounts', code)).body.discount.code, 'FESTIVE20');
  assert.equal((await boss('POST', '/admin/discounts', code)).status, 409);
  const call = await customer();
  const preview = () => call('POST', '/discounts/preview', { items: [{ productId: 2, quantity: 1 }], discountCode: 'FESTIVE20' });
  assert.equal((await preview()).body.discount, 6980);
  await boss('PATCH', '/admin/discounts/FESTIVE20', { active: false });
  assert.equal((await preview()).status, 400);
  const summary = (await boss('GET', '/admin/summary')).body;
  assert.ok(summary.lowStock.some((p: { name: string }) => p.name === 'Wall Clock'));
  assert.ok(summary.salesPaise > 0);
});

test('very large orders are refused clearly, and the dashboard copes with large sales', async () => {
  const boss = await admin();
  const input = { name: 'Costly Item', description: 'The highest price', category: 'Home', pricePaise: 100_000_000, stock: 100, imageUrl: '/images/lamp.jpg', active: true };
  const { id } = (await boss('POST', '/admin/products', input)).body.product;
  const other = (await boss('POST', '/admin/products', input)).body.product.id;
  const buyer = await customer();
  const refused = await buyer('POST', '/orders', order([{ productId: id, quantity: 10 }, { productId: other, quantity: 1 }]));
  assert.equal(refused.status, 400);
  assert.match(refused.body.error, /too large/);
  assert.equal(await stockOf(id), 100);
  for (let i = 0; i < 3; i++) assert.equal((await buyer('POST', '/orders', order([{ productId: id, quantity: 10 }]))).status, 201);
  const summary = await boss('GET', '/admin/summary');
  assert.equal(summary.status, 200);
  assert.ok(summary.body.salesPaise >= 3_000_000_000);
});
