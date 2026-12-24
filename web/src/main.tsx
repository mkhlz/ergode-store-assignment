import { StrictMode, useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { api } from './api.ts';
import { OfferBar } from './OfferBar.tsx';
import { Admin } from './pages/Admin.tsx';
import { Cart } from './pages/Cart.tsx';
import { Login } from './pages/Login.tsx';
import { MyOrders } from './pages/Orders.tsx';
import { ProductPage, Shop } from './pages/Shop.tsx';
import { StoreProvider, useStore } from './store.tsx';
import './styles.css';

// Hides pages the visitor cannot use. The real protection is on the server.
function Guard({ admin, children }: { admin?: boolean; children: ReactNode }) {
  const { user } = useStore();
  const location = useLocation();
  if (user === undefined) return <p>Loading…</p>;
  if (!user) return <Navigate to={`/login?next=${location.pathname}`} replace />;
  if (admin && user.role !== 'admin') return <p className="error">Admins only.</p>;
  return children;
}

function shopLink(category: string, q?: string | null) {
  const params = new URLSearchParams();
  if (category) params.set('category', category);
  if (q) params.set('q', q);
  return params.size ? `/?${params}` : '/';
}

function Header() {
  const { user, setUser, cart } = useStore();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const [categories, setCategories] = useState<string[]>([]);
  const params = new URLSearchParams(pathname === '/' ? search : '');
  const chosen = params.getAll('category');
  const category = chosen.length === 1 ? chosen[0] : '';
  const count = cart.reduce((sum, item) => sum + item.quantity, 0);

  useEffect(() => {
    api('/products').then((data) => setCategories(data.categories), () => {});
  }, [pathname]);

  // The search lives in the address, so it works from any page and can be shared.
  function searchFor(q: string) {
    q ? params.set('q', q) : params.delete('q');
    navigate(`/?${params}`, { replace: pathname === '/' });
  }

  async function signOut() {
    await api('/logout', 'POST');
    setUser(null);
    navigate('/');
  }

  return (
    <header>
      <div className="bar">
        <Link to="/" className="brand">Corner<span>Store</span><small>delivering to Mumbai 400093</small></Link>
        <form className="search" role="search" onSubmit={(e) => { e.preventDefault(); document.getElementById('results')?.scrollIntoView(); }}>
          <select aria-label="Category" value={category} onChange={(e) => navigate(shopLink(e.target.value, params.get('q')))}>
            <option value="">All</option>
            {categories.map((c) => <option key={c}>{c}</option>)}
          </select>
          <input type="search" aria-label="Search products" placeholder="Search products"
            value={params.get('q') ?? ''} onChange={(e) => searchFor(e.target.value)} />
          <button type="submit">Search</button>
        </form>
        <nav className="account" aria-label="Account">
          {user?.role === 'admin' && <NavLink to="/admin"><small>Manage</small>Admin</NavLink>}
          {user
            ? <button className="link" onClick={signOut}><small>Hello, {user.name.split(' ')[0]}</small>Sign out</button>
            : <NavLink to="/login"><small>Hello, sign in</small>Account</NavLink>}
          <NavLink to="/orders"><small>Track</small>My orders</NavLink>
          <NavLink to="/cart" className="cart-link"><small>View</small>Cart (<span>{count}</span>)</NavLink>
        </nav>
      </div>
      <nav className="departments" aria-label="Departments">
        {['', ...categories].map((c) => (
          <Link key={c} to={shopLink(c)}
            aria-current={pathname === '/' && (c ? category === c : !chosen.length) ? 'page' : undefined}>
            {c || 'All Departments'}
          </Link>
        ))}
      </nav>
    </header>
  );
}

/** New pages open at the top; Back keeps the browser's own position. */
function ScrollToTop() {
  const { pathname } = useLocation();
  const type = useNavigationType();
  useEffect(() => { if (type !== 'POP') window.scrollTo(0, 0); }, [pathname]);
  return null;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StoreProvider>
      <BrowserRouter>
        <ScrollToTop />
        <OfferBar />
        <Header />
        <main>
          <Routes>
            <Route path="/" element={<Shop />} />
            <Route path="/product/:id" element={<ProductPage />} />
            <Route path="/cart" element={<Cart />} />
            <Route path="/login" element={<Login />} />
            <Route path="/orders" element={<Guard><MyOrders /></Guard>} />
            <Route path="/admin" element={<Guard admin><Admin /></Guard>} />
            <Route path="*" element={<p>Page not found.</p>} />
          </Routes>
        </main>
        <footer>Demo store built for a coding assessment. Products, prices and ratings are samples; no real orders.</footer>
      </BrowserRouter>
    </StoreProvider>
  </StrictMode>,
);
