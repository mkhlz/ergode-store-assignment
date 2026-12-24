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

function StockNote({ stock }: { stock: number }) {
  if (stock === 0) return <span className="low">Sold out</span>;
  if (stock <= 5) return <span className="low">Only {stock} left</span>;
  return null;
}

/** Percentage below the list price, or 0 when there is none. */
const saving = (p: Product) => (p.mrpPaise ? Math.round((1 - p.pricePaise / p.mrpPaise) * 100) : 0);

function Stars({ product: p }: { product: Product }) {
  if (!p.rating) return null;
  return (
    <p className="stars">
      <span aria-hidden="true"><span>★★★★★</span><span style={{ width: `${p.rating * 20}%` }}>★★★★★</span></span>
      {p.rating.toFixed(1)} ({p.reviewCount.toLocaleString('en-IN')})
    </p>
  );
}

function Price({ product: p }: { product: Product }) {
  return (
    <p className="price">
      <sup>₹</sup>{rupees(p.pricePaise).slice(1)}
      {p.mrpPaise && <> <s aria-label={`List price ${rupees(p.mrpPaise)}`}>{rupees(p.mrpPaise)}</s></>}
    </p>
  );
}

function ProductCard({ product: p }: { product: Product }) {
  return (
    <article className="card">
      <Link to={`/product/${p.id}`} className="photo">
        <img src={p.imageUrl} alt={p.name} loading="lazy" />
        {saving(p) > 0 && <span className="badge">-{saving(p)}%</span>}
      </Link>
      <div className="card-body">
        <p className="eyebrow">{p.category}</p>
        <h2><Link to={`/product/${p.id}`}>{p.name}</Link></h2>
        <Stars product={p} />
        <Price product={p} />
        <p className="delivery"><b>FREE</b> delivery tomorrow</p>
        <StockNote stock={p.stock} />
        <AddButton product={p} />
      </div>
    </article>
  );
}

// "Featured" keeps the order the server sends.
const SORTS: Record<string, (a: Product, b: Product) => number> = {
  low: (a, b) => a.pricePaise - b.pricePaise,
  high: (a, b) => b.pricePaise - a.pricePaise,
  rated: (a, b) => (b.rating ?? 0) - (a.rating ?? 0),
};

const PRICES: Record<string, { label: string; min: number; max: number }> = {
  low: { label: 'Under ₹500', min: 0, max: 49999 },
  mid: { label: '₹500 to ₹1,000', min: 50000, max: 100000 },
  high: { label: 'Over ₹1,000', min: 100001, max: Infinity },
};

export function Shop() {
  const [params, setParams] = useSearchParams();
  const [found, setFound] = useState<Product[]>();
  const [error, setError] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const q = params.get('q') ?? '';
  const chosen = params.getAll('category');
  const price = params.get('price') ?? '';
  const topRated = params.get('rating') === '4.5';
  const sort = params.get('sort') ?? '';

  // The server searches; category, price and rating then narrow that list here, so counts can be shown.
  useEffect(() => {
    let stale = false;
    api(`/products?${new URLSearchParams({ q })}`).then(
      (result) => { if (!stale) { setFound(result.products); setError(''); } },
      (e) => !stale && setError(e.message),
    );
    return () => { stale = true; }; // ignore replies to older searches
  }, [q]);

  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    value ? next.set(key, value) : next.delete(key);
    setParams(next, { replace: true });
  };

  const toggleCategory = (name: string) => {
    const next = new URLSearchParams(params);
    chosen.includes(name) ? next.delete('category', name) : next.append('category', name);
    setParams(next, { replace: true });
  };

  const range = PRICES[price];
  const matching = found?.filter((p) =>
    (!range || (p.pricePaise >= range.min && p.pricePaise <= range.max)) && (!topRated || (p.rating ?? 0) >= 4.5));
  const products = matching?.filter((p) => !chosen.length || chosen.includes(p.category));
  if (SORTS[sort]) products?.sort(SORTS[sort]);
  const categories = [...new Set([...(found ?? []).map((p) => p.category), ...chosen])].sort();
  const applied = [
    ...chosen.map((name) => ({ label: name, remove: () => toggleCategory(name) })),
    ...(q ? [{ label: `“${q}”`, remove: () => update('q', '') }] : []),
    ...(range ? [{ label: range.label, remove: () => update('price', '') }] : []),
    ...(topRated ? [{ label: '4.5 & up', remove: () => update('rating', '') }] : []),
  ];

  return (
    <div className="shop">
      <aside className={showFilters ? 'filters open' : 'filters'} id="filters" aria-label="Filters">
        <fieldset>
          <legend>Department</legend>
          {categories.map((c) => (
            <label key={c}>
              <input type="checkbox" checked={chosen.includes(c)} onChange={() => toggleCategory(c)} />
              {c}
              <small>{matching?.filter((p) => p.category === c).length}</small>
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend>Price</legend>
          {[['', 'Any price'], ...Object.entries(PRICES).map(([key, { label }]) => [key, label])].map(([key, label]) => (
            <label key={key}>
              <input type="radio" name="price" checked={price === key} onChange={() => update('price', key)} />
              {label}
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend>Customer Review</legend>
          <label>
            <input type="checkbox" checked={topRated} onChange={(e) => update('rating', e.target.checked ? '4.5' : '')} />
            ★ 4.5 &amp; up
          </label>
        </fieldset>
      </aside>

      <div className="results" id="results">
        <div className="toolbar">
          <h1>Products <small aria-live="polite">{products && `${products.length} ${products.length === 1 ? 'result' : 'results'}`}</small></h1>
          <div className="tools">
            <button type="button" className="secondary filter-toggle" aria-expanded={showFilters} aria-controls="filters"
              onClick={() => setShowFilters(!showFilters)}>Filters</button>
            <select aria-label="Sort by" value={sort} onChange={(e) => update('sort', e.target.value)}>
              <option value="">Sort: Featured</option>
              <option value="low">Price: Low to high</option>
              <option value="high">Price: High to low</option>
              <option value="rated">Top rated</option>
            </select>
          </div>
        </div>
        {applied.length > 0 && (
          <div className="applied">
            {applied.map(({ label, remove }) => (
              <button key={label} type="button" className="secondary" aria-label={`Remove filter ${label}`} onClick={remove}>
                {label} ×
              </button>
            ))}
            {applied.length > 1 && <button type="button" className="link" onClick={() => setParams({}, { replace: true })}>Clear all</button>}
          </div>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        {!found && !error && <p className="muted">Loading products…</p>}
        {products?.length === 0 && (
          <div className="empty">
            <h2>No products match</h2>
            <p>Try another word or clear the filters.</p>
            <button type="button" className="secondary" onClick={() => setParams({}, { replace: true })}>Clear all</button>
          </div>
        )}
        <div className="grid">
          {products?.map((p) => <ProductCard key={p.id} product={p} />)}
        </div>
      </div>
    </div>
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
        <Link to="/">Shop</Link> / <Link to={`/?${new URLSearchParams({ category: product.category })}`}>{product.category}</Link> / {product.name}
      </p>
      <div className="panel detail">
        <img src={product.imageUrl} alt={product.name} />
        <div className="detail-info">
          <p className="eyebrow">{product.category}</p>
          <h1>{product.name}</h1>
          <Stars product={product} />
          <div className="big"><Price product={product} /></div>
          <p className="muted">{saving(product) > 0 && <b className="save">Save {saving(product)}%. </b>}Inclusive of all taxes</p>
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
