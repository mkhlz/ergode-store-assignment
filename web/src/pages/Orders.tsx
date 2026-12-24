import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, rupees, type Order } from '../api.ts';
import { payForOrder } from '../pay.ts';
import { useStore } from '../store.tsx';

export function useOrders(path: string) {
  const [orders, setOrders] = useState<Order[]>();
  const [error, setError] = useState('');
  const load = useCallback(
    () => api(path).then((data) => setOrders(data.orders), (e) => setError(e.message)),
    [path],
  );
  useEffect(() => void load(), [load]);
  return { orders, error, setError, load };
}

const STEPS = ['placed', 'confirmed', 'shipped', 'delivered'];
const when = (date: string) => new Date(date).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

/** The activity timeline: each step with the time it happened. */
function Timeline({ order }: { order: Order }) {
  const steps = order.status === 'cancelled' ? order.events.map((e) => e.status) : STEPS;
  return (
    <ol className="timeline">
      {steps.map((step) => {
        const event = order.events.find((e) => e.status === step);
        return (
          <li key={step} className={event ? (step === 'cancelled' ? 'done cancelled' : 'done') : ''}>
            <b>{step}</b>
            <small>{event ? when(event.createdAt) : 'pending'}</small>
          </li>
        );
      })}
    </ol>
  );
}

export function OrderCard({ order, children }: { order: Order; children?: ReactNode }) {
  const payment = order.paymentMethod === 'cod'
    ? 'Cash on delivery'
    : order.paymentStatus === 'paid' ? 'Paid online' : 'Payment pending';
  return (
    <article className="panel order">
      <div className="order-head">
        <h3>Order #{order.id} <span className={`status ${order.status}`}>{order.status}</span></h3>
        <span className="muted">{when(order.createdAt)} · {payment}</span>
      </div>
      <Timeline order={order} />
      <ul className="items">
        {order.items.map((item, i) => (
          <li key={i}>
            <span>{item.quantity} × {item.name}</span>
            <span>{rupees(item.unitPricePaise * item.quantity)}</span>
          </li>
        ))}
        {order.discountPaise > 0 && (
          <li className="success"><span>Discount ({order.discountCode})</span><span>−{rupees(order.discountPaise)}</span></li>
        )}
        <li className="total"><span>Total</span><span>{rupees(order.totalPaise)}</span></li>
      </ul>
      <p className="muted">
        Deliver to {order.shipName}, {order.shipAddress}, {order.shipCity} {order.shipPincode} · {order.shipPhone}
      </p>
      {children}
    </article>
  );
}

export function MyOrders() {
  const { orders, error, setError, load } = useOrders('/orders');
  const { user } = useStore();
  const [params] = useSearchParams();

  async function pay(id: number) {
    setError('');
    try {
      await payForOrder(id, user!);
    } catch (e) {
      setError((e as Error).message);
    }
    await load();
  }

  return (
    <div className="narrow">
      <h1>Your orders</h1>
      {params.get('placed') && <p className="notice">Order #{params.get('placed')} placed. Thank you!</p>}
      {error && <p className="error">{error}</p>}
      {orders?.length === 0 && <p className="empty">You have no orders yet.</p>}
      {orders?.map((order) => (
        <OrderCard key={order.id} order={order}>
          {order.paymentMethod === 'online' && order.paymentStatus === 'pending' && order.status !== 'cancelled' && (
            <button onClick={() => pay(order.id)}>Pay {rupees(order.totalPaise)} now</button>
          )}
        </OrderCard>
      ))}
    </div>
  );
}
