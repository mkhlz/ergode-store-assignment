import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, rupees, type Product } from '../api.ts';
import { payForOrder } from '../pay.ts';
import { MAX_QUANTITY, useStore } from '../store.tsx';

// The same rules are enforced on the server; these only give earlier feedback.
const FIELDS = [
  { key: 'name', label: 'Full name', autoComplete: 'name', minLength: 2 },
  { key: 'phone', label: 'Mobile number', autoComplete: 'tel-national', pattern: '[6-9][0-9]{9}', title: '10-digit mobile number' },
  { key: 'address', label: 'Address', autoComplete: 'street-address', minLength: 8, wide: true },
  { key: 'city', label: 'City', autoComplete: 'address-level2', minLength: 2 },
  { key: 'pincode', label: 'PIN code', autoComplete: 'postal-code', pattern: '[1-9][0-9]{5}', title: '6-digit PIN code' },
] as const;

export function Cart() {
  const { cart, setQuantity, clearCart, user } = useStore();
  const navigate = useNavigate();
  const [products, setProducts] = useState<Product[]>();
  const [shipping, setShipping] = useState({ name: '', phone: '', address: '', city: '', pincode: '' });
  const [code, setCode] = useState('');
  const [discount, setDiscount] = useState<{ code: string; discount: number }>();
  const [online, setOnline] = useState(false);
  const [method, setMethod] = useState<'cod' | 'online'>('cod');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const requestId = useRef<string>(undefined);

  const loadProducts = () => api('/products').then((data) => setProducts(data.products), (e) => setError(e.message));
  useEffect(() => {
    void loadProducts();
    api('/payments/config').then((data) => setOnline(data.online), () => {});
  }, []);
  // A changed cart is a new order, and any discount must be worked out again.
  useEffect(() => {
    requestId.current = undefined;
    setDiscount(undefined);
  }, [cart]);

  if (!products) return <p className="muted">{error || 'Loading…'}</p>;
  if (cart.length === 0) {
    return (
      <div className="empty">
        <h1>Your cart is empty</h1>
        <Link to="/" className="button">Browse products</Link>
      </div>
    );
  }

  const lines = cart.map((item) => ({ ...item, product: products.find((p) => p.id === item.productId) }));
  // Shown for convenience only; the server calculates the amount that is saved.
  const subtotal = lines.reduce((sum, l) => sum + (l.product?.pricePaise ?? 0) * l.quantity, 0);
  const unavailable = lines.some((l) => !l.product || l.product.stock < l.quantity);

  const total = subtotal - (discount?.discount ?? 0);

  // Typed in the box but not applied yet.
  const codeWaiting = code.trim() !== '' && code.trim().toUpperCase() !== discount?.code;

  function removeCode() {
    setCode('');
    setDiscount(undefined);
    setError('');
  }

  async function applyCode() {
    setError('');
    setDiscount(undefined);
    try {
      setDiscount(await api('/discounts/preview', 'POST', { items: cart, discountCode: code }));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function checkout(event: FormEvent) {
    event.preventDefault();
    if (codeWaiting) return applyCode(); // show the new total before ordering
    setBusy(true);
    setError('');
    requestId.current ??= crypto.randomUUID();
    try {
      const { orderId } = await api('/orders', 'POST', {
        requestId: requestId.current, items: cart, shipping, discountCode: discount?.code, paymentMethod: method,
        shownTotalPaise: total,
      });
      clearCart();
      // If payment fails or is closed, the order stays and can be paid from "My orders".
      if (method === 'online') await payForOrder(orderId, user!).catch(() => false);
      navigate(`/orders?placed=${orderId}`);
    } catch (e) {
      setError((e as Error).message);
      setDiscount(undefined);
      await loadProducts(); // show current prices and stock
      setBusy(false);
    }
  }

  return (
    <>
      <h1>Your cart</h1>
      <div className="checkout">
        <div>
          <section className="panel">
            {lines.map(({ productId, quantity, product }) => (
              <div className="line" key={productId}>
                {product && <img src={product.imageUrl} alt="" />}
                <div className="line-info">
                  <b>{product?.name ?? 'No longer available'}</b>
                  {product && <span className="muted">{rupees(product.pricePaise)} each</span>}
                  {product && product.stock < quantity && <span className="error">Only {product.stock} in stock</span>}
                  <button className="link" onClick={() => setQuantity(productId, 0)}>Remove</button>
                </div>
                <div className="quantity">
                  <button aria-label="Decrease quantity" onClick={() => setQuantity(productId, quantity - 1)}>−</button>
                  <span>{quantity}</span>
                  <button aria-label="Increase quantity" onClick={() => setQuantity(productId, quantity + 1)}
                    disabled={!product || quantity >= Math.min(product.stock, MAX_QUANTITY)}>+</button>
                </div>
                <b className="amount">{product && rupees(product.pricePaise * quantity)}</b>
              </div>
            ))}
          </section>

          {user ? (
            <form id="checkout" onSubmit={checkout} className="panel fields">
              <h2>Delivery details</h2>
              {FIELDS.map(({ key, label, ...rules }) => (
                <label key={key} className={'wide' in rules ? 'wide' : ''}>
                  {label}
                  <input required autoComplete={rules.autoComplete}
                    minLength={'minLength' in rules ? rules.minLength : undefined}
                    pattern={'pattern' in rules ? rules.pattern : undefined}
                    title={'title' in rules ? rules.title : undefined}
                    value={shipping[key]} onChange={(e) => setShipping({ ...shipping, [key]: e.target.value })} />
                </label>
              ))}
              <h2>Payment</h2>
              <label className="choice wide">
                <input type="radio" name="method" checked={method === 'cod'} onChange={() => setMethod('cod')} />
                Cash on delivery
              </label>
              {online && (
                <label className="choice wide">
                  <input type="radio" name="method" checked={method === 'online'} onChange={() => setMethod('online')} />
                  Pay online (Razorpay test mode, no real money)
                </label>
              )}
            </form>
          ) : (
            <p className="panel"><Link to="/login?next=/cart">Sign in or register</Link> to check out.</p>
          )}
        </div>

        <aside className="panel summary">
          <h2>Order summary</h2>
          <p><span>Subtotal</span><span>{rupees(subtotal)}</span></p>
          {discount && <p className="success">
            <span>Discount ({discount.code}) <button type="button" className="link" aria-label={`Remove discount ${discount.code}`} onClick={removeCode}>Remove</button></span>
            <span>−{rupees(discount.discount)}</span>
          </p>}
          <p><span>Delivery</span><span>Free</span></p>
          <p className="total"><span>Total</span><span>{rupees(total)}</span></p>
          {user && (
            <>
              <div className="row">
                <input aria-label="Discount code" value={code} onChange={(e) => (e.target.value.trim() ? setCode(e.target.value) : removeCode())}
                  placeholder="Discount code" />
                <button type="button" className="secondary" onClick={applyCode} disabled={!code.trim()}>Apply</button>
              </div>
              {error && <p className="error" role="alert">{error}</p>}
              <button type="submit" form="checkout" className="wide-button" disabled={busy || unavailable}>
                {busy ? 'Placing order…' : codeWaiting ? 'Apply code and review total' : 'Place order'}
              </button>
            </>
          )}
        </aside>
      </div>
    </>
  );
}
