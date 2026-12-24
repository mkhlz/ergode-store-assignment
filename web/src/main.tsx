import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { api } from './api.ts';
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

function Header() {
  const { user, setUser, cart } = useStore();
  const navigate = useNavigate();
  const count = cart.reduce((sum, item) => sum + item.quantity, 0);

  async function signOut() {
    await api('/logout', 'POST');
    setUser(null);
    navigate('/');
  }

  return (
    <header>
      <div className="bar">
        <Link to="/" className="brand"><span aria-hidden="true">CS</span> Corner Store</Link>
        <nav>
          <NavLink to="/" end>Shop</NavLink>
          {user && <NavLink to="/orders">My orders</NavLink>}
          {user?.role === 'admin' && <NavLink to="/admin">Admin</NavLink>}
          {user
            ? <button className="link" onClick={signOut}>Sign out</button>
            : <NavLink to="/login">Sign in</NavLink>}
          <NavLink to="/cart" className="cart-link">Cart <b>{count}</b></NavLink>
        </nav>
      </div>
    </header>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StoreProvider>
      <BrowserRouter>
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
        <footer>Demo store built for a coding assessment. Sample products, no real orders.</footer>
      </BrowserRouter>
    </StoreProvider>
  </StrictMode>,
);
