import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api, rupees, type Product } from '../api.ts';
import { MAX_QUANTITY, useStore } from '../store.tsx';

function AddButton({ product }: { product: Product }) {
  const { cart, add } = useStore();
  const inCart = cart.find((item) => item.productId === product.id)?.quantity ?? 0;
  if (product.stock === 0) return <button disabled>Out of stock</button>;
  return (
    <button onClick={() => add(product)} disabled={inCart >= Math.min(product.stock, MAX_QUANTITY)}>
      {inCart ? `Add another (${inCart} in cart)` : 'Add to cart'}
    </button>
  );
}

function StockBadge({ stock }: { stock: number }) {
  if (stock === 0) return <span className="badge out">Sold out</span>;
  if (stock <= 5) return <span className="badge low">Only {stock} left</span>;
  return null;
}

function ProductCard({ product: p }: { product: Product }) {
  return (
    <article className="card">
      <Link to={`/product/${p.id}`} className="photo">
        <img src={p.imageUrl} alt={p.name} loading="lazy" />
        <StockBadge stock={p.stock} />
      </Link>
      <div className="card-body">
        <p className="eyebrow">{p.category}</p>
        <h3><Link to={`/product/${p.id}`}>{p.name}</Link></h3>
        <p className="price">{rupees(p.pricePaise)}</p>
        <AddButton product={p} />
      </div>
    </article>
  );
}

const SORTS: Record<string, (a: Product, b: Product) => number> = {
  name: (a, b) => a.name.localeCompare(b.name),
  low: (a, b) => a.pricePaise - b.pricePaise,
  high: (a, b) => b.pricePaise - a.pricePaise,
};

export function Shop() {
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState<{ products: Product[]; categories: string[] }>();
  const [error, setError] = useState('');
  const q = params.get('q') ?? '';
  const category = params.get('category') ?? '';
  const sort = params.get('sort') ?? 'name';

  useEffect(() => {
    let stale = false;
    api(`/products?${new URLSearchParams({ q, category })}`).then(
      (result) => !stale && setData(result),
      (e) => !stale && setError(e.message),
    );
    return () => { stale = true; }; // ignore replies to older searches
  }, [q, category]);

  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    value ? next.set(key, value) : next.delete(key);
    setParams(next, { replace: true });
  };
  const products = data && [...data.products].sort(SORTS[sort] ?? SORTS.name);

  return (
    <>
      <section className="hero">
        <h1>Everyday things, well chosen.</h1>
        <p>Free delivery on every order. Use <b>WELCOME10</b> for 10% off orders of ₹500 or more.</p>
        <input type="search" aria-label="Search products" placeholder="Search for a lamp, a mug, a backpack…"
          value={q} onChange={(e) => update('q', e.target.value)} />
      </section>
      <div className="toolbar">
        <div className="chips" role="group" aria-label="Category">
          {['', ...(data?.categories ?? [])].map((c) => (
            <button key={c} className="chip" aria-pressed={category === c} onClick={() => update('category', c)}>
              {c || 'All'}
            </button>
          ))}
        </div>
        <select aria-label="Sort by" value={sort} onChange={(e) => update('sort', e.target.value)}>
          <option value="name">Name A to Z</option>
          <option value="low">Price: low to high</option>
          <option value="high">Price: high to low</option>
        </select>
      </div>
      {error && <p className="error">{error}</p>}
      {!data && !error && <p className="muted">Loading products…</p>}
      {products?.length === 0 && <p className="empty">No products match your search.</p>}
      <div className="grid">
        {products?.map((p) => <ProductCard key={p.id} product={p} />)}
      </div>
    </>
  );
}

export function ProductPage() {
  const { id } = useParams();
  const [product, setProduct] = useState<Product>();
  const [related, setRelated] = useState<Product[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    let stale = false;
    setProduct(undefined);
    setRelated([]);
    setError('');
    api(`/products/${id}`).then(async (data) => {
      if (stale) return;
      setProduct(data.product);
      const same = await api(`/products?${new URLSearchParams({ category: data.product.category })}`);
      if (!stale) setRelated(same.products.filter((p: Product) => p.id !== data.product.id).slice(0, 4));
    }).catch((e) => !stale && setError(e.message));
    return () => { stale = true; };
  }, [id]);

  if (error) return <p className="error">{error}</p>;
  if (!product) return <p className="muted">Loading…</p>;
  return (
    <>
      <p className="crumbs">
        <Link to="/">Shop</Link> / <Link to={`/?category=${product.category}`}>{product.category}</Link> / {product.name}
      </p>
      <div className="detail">
        <img src={product.imageUrl} alt={product.name} />
        <div className="detail-info">
          <p className="eyebrow">{product.category}</p>
          <h1>{product.name}</h1>
          <p className="price big">{rupees(product.pricePaise)} <small>incl. of all taxes</small></p>
          <p>{product.description}</p>
          <p className={product.stock > 5 ? 'success' : 'warning'}>
            {product.stock === 0 ? 'Out of stock' : product.stock <= 5 ? `Only ${product.stock} left` : 'In stock'}
          </p>
          <AddButton product={product} />
          <ul className="perks"><li>Free delivery</li><li>Cash on delivery available</li></ul>
        </div>
      </div>
      {related.length > 0 && (
        <>
          <h2>More in {product.category}</h2>
          <div className="grid">{related.map((p) => <ProductCard key={p.id} product={p} />)}</div>
        </>
      )}
    </>
  );
}
