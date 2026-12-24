import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, rupees, type Product } from '../api.ts';
import { OrderCard, useOrders } from './Orders.tsx';

const EMPTY = { name: '', description: '', category: '', price: '', mrp: '', stock: '0', imageUrl: '/images/lamp.jpg', active: true };

type Shared = { version: number; changed: () => void };

function Products({ version, changed }: Shared) {
  const [products, setProducts] = useState<Product[]>([]);
  const [form, setForm] = useState(EMPTY);
  const [editing, setEditing] = useState<number>();
  const [error, setError] = useState('');

  const formRef = useRef<HTMLFormElement>(null);

  const load = () => api('/admin/products').then((d) => setProducts(d.products), (e) => setError(e.message));
  useEffect(() => void load(), [version]);

  function edit(p?: Product) {
    setError('');
    setEditing(p?.id);
    setForm(p ? { ...p, price: (p.pricePaise / 100).toFixed(2), mrp: p.mrpPaise ? (p.mrpPaise / 100).toFixed(2) : '', stock: String(p.stock) } : EMPTY);
    if (p) formRef.current?.querySelector('input')?.focus();
  }

  async function save(body: object, id?: number) {
    setError('');
    try {
      await api(id ? `/admin/products/${id}` : '/admin/products', id ? 'PUT' : 'POST', body);
      edit();
      changed();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const { price, mrp, stock, ...rest } = form;
    save({ ...rest, pricePaise: Math.round(Number(price) * 100), mrpPaise: mrp ? Math.round(Number(mrp) * 100) : null, stock: Number(stock) }, editing);
  }

  const input = (key: 'name' | 'description' | 'category' | 'price' | 'mrp' | 'stock' | 'imageUrl', label: string, type = 'text') => (
    <label>
      {label}
      <input type={type} required={key !== 'mrp'} min={type === 'number' ? 0 : undefined} step={key === 'price' || key === 'mrp' ? '0.01' : undefined}
        value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </label>
  );

  return (
    <>
      <div className="scroll">
        <table>
          <thead><tr><th>Name</th><th>Category</th><th>Price</th><th>Stock</th><th>Status</th><th /></tr></thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id} className={p.active ? '' : 'inactive'}>
                <td><span className="thumb"><img src={p.imageUrl} alt="" />{p.name}</span></td>
                <td>{p.category}</td>
                <td>{rupees(p.pricePaise)}</td>
                <td>{p.stock} {p.active && p.stock <= 5 && <span className="warning">low</span>}</td>
                <td>{p.active ? 'Active' : 'Deactivated'}</td>
                <td className="row">
                  <button className="secondary" onClick={() => edit(p)}>Edit</button>
                  <button className="secondary" onClick={() => save({ ...p, active: !p.active }, p.id)}>
                    {p.active ? 'Deactivate' : 'Activate'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form ref={formRef} onSubmit={submit} className="panel form">
        <h2>{editing ? `Edit product #${editing}` : 'New product'}</h2>
        {input('name', 'Name')}
        {input('description', 'Description')}
        {input('category', 'Category')}
        {input('price', 'Price (₹)', 'number')}
        {input('mrp', 'List price (₹, optional, shown crossed out)', 'number')}
        {input('stock', 'Stock', 'number')}
        {input('imageUrl', 'Image (https link or /images/ file)')}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row">
          <button type="submit">{editing ? 'Save changes' : 'Add product'}</button>
          {editing && <button type="button" className="secondary" onClick={() => edit()}>Cancel</button>}
        </div>
      </form>
    </>
  );
}

function ManageOrders({ changed }: Shared) {
  const { orders, error, setError, load } = useOrders('/admin/orders');

  async function move(id: number, status: string) {
    setError('');
    try {
      await api(`/admin/orders/${id}`, 'PATCH', { status });
    } catch (e) {
      setError((e as Error).message);
    }
    await load();
    changed();
  }

  return (
    <>
      {error && <p className="error">{error}</p>}
      {orders?.length === 0 && <p>No orders yet.</p>}
      {orders?.map((order) => (
        <OrderCard key={order.id} order={order}>
          <p className="muted">Customer: {order.email}</p>
          <div className="row">
            {order.nextStatus.filter((status) => status === 'cancelled' || order.paymentMethod === 'cod'
              || order.paymentStatus === 'paid').map((status) => (
              <button key={status} className={status === 'cancelled' ? 'secondary' : undefined} onClick={() => move(order.id, status)}>Mark {status}</button>
            ))}
          </div>
        </OrderCard>
      ))}
    </>
  );
}

type Summary = { orders: number; toShip: number; salesPaise: number; lowStock: Product[] };

/** Totals and low-stock alerts, with a quick restock. */
function Overview({ version, changed }: Shared) {
  const [summary, setSummary] = useState<Summary>();
  const load = () => api('/admin/summary').then(setSummary, () => {});
  useEffect(() => void load(), [version]);

  async function restock(p: Product) {
    await api(`/admin/products/${p.id}`, 'PUT', { ...p, stock: p.stock + 20 });
    changed();
  }

  if (!summary) return null;
  return (
    <>
      <div className="stats">
        <div><small>Sales</small><b>{rupees(summary.salesPaise)}</b></div>
        <div><small>Orders</small><b>{summary.orders}</b></div>
        <div><small>To ship</small><b>{summary.toShip}</b></div>
        <div className={summary.lowStock.length ? 'alert' : ''}><small>Low stock</small><b>{summary.lowStock.length}</b></div>
      </div>
      {summary.lowStock.length > 0 && (
        <div className="low-stock" role="alert">
          <b>Low stock:</b>
          {summary.lowStock.map((p) => (
            <span key={p.id}>
              {p.name} ({p.stock} left) <button className="link" onClick={() => restock(p)}>Restock +20</button>
            </span>
          ))}
        </div>
      )}
    </>
  );
}

type Discount = { code: string; percent: number; minSubtotalPaise: number; active: boolean };

function Discounts() {
  const [discounts, setDiscounts] = useState<Discount[]>([]);
  const [form, setForm] = useState({ code: '', percent: '10', minimum: '0' });
  const [error, setError] = useState('');
  const load = () => api('/admin/discounts').then((d) => setDiscounts(d.discounts), (e) => setError(e.message));
  useEffect(() => void load(), []);

  async function send(path: string, method: string, body: object) {
    setError('');
    try {
      await api(path, method, body);
      await load();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  }

  async function create(event: FormEvent) {
    event.preventDefault();
    const body = { code: form.code, percent: Number(form.percent), minSubtotalPaise: Math.round(Number(form.minimum) * 100) };
    if (await send('/admin/discounts', 'POST', body)) setForm({ code: '', percent: '10', minimum: '0' });
  }

  const input = (key: keyof typeof form, label: string, type = 'number') => (
    <label>
      {label}
      <input type={type} required value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </label>
  );

  return (
    <>
      <div className="scroll">
        <table>
          <thead><tr><th>Code</th><th>Off</th><th>Minimum order</th><th>Status</th><th /></tr></thead>
          <tbody>
            {discounts.map((d) => (
              <tr key={d.code} className={d.active ? '' : 'inactive'}>
                <td><b>{d.code}</b></td>
                <td>{d.percent}%</td>
                <td>{rupees(d.minSubtotalPaise)}</td>
                <td>{d.active ? 'Active' : 'Off'}</td>
                <td>
                  <button className="secondary" onClick={() => send(`/admin/discounts/${d.code}`, 'PATCH', { active: !d.active })}>
                    {d.active ? 'Turn off' : 'Turn on'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form onSubmit={create} className="panel form">
        <h2>New code</h2>
        {input('code', 'Code', 'text')}
        {input('percent', 'Percent off (1 to 90)')}
        {input('minimum', 'Minimum order (₹)')}
        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit">Create code</button>
      </form>
    </>
  );
}

const TABS = ['orders', 'products', 'discounts'] as const;

export function Admin() {
  const [tab, setTab] = useState<(typeof TABS)[number]>('orders');
  // Bumped after any change, so the totals above are fetched again.
  const [version, setVersion] = useState(0);
  const shared = { version, changed: () => setVersion((v) => v + 1) };
  return (
    <>
      <h1>Admin dashboard</h1>
      <Overview {...shared} />
      <div className="chips tabs">
        {TABS.map((name) => (
          <button key={name} className="chip" aria-pressed={tab === name}
            onClick={() => { setTab(name); shared.changed(); }}>
            {name}
          </button>
        ))}
      </div>
      {tab === 'orders' && <ManageOrders {...shared} />}
      {tab === 'products' && <Products {...shared} />}
      {tab === 'discounts' && <Discounts />}
    </>
  );
}
