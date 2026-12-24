// Shared state: who is signed in and what is in the cart.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, type Product, type User } from './api.ts';

// The cart keeps only ids and quantities. Prices are always fetched fresh.
export type CartItem = { productId: number; quantity: number };
export const MAX_QUANTITY = 20;

type Store = {
  user: User | null | undefined; // undefined while loading
  setUser: (user: User | null) => void;
  cart: CartItem[];
  setQuantity: (productId: number, quantity: number) => void;
  add: (product: Product) => void;
  clearCart: () => void;
};

const Context = createContext<Store>(null!);
export const useStore = () => useContext(Context);

function savedCart(): CartItem[] {
  try {
    const value = JSON.parse(localStorage.getItem('cart') ?? '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [cart, setCart] = useState(savedCart);

  useEffect(() => {
    api('/me').then((data) => setUser(data.user), () => setUser(null));
  }, []);
  useEffect(() => localStorage.setItem('cart', JSON.stringify(cart)), [cart]);

  const setQuantity = (productId: number, quantity: number) =>
    setCart((items) => {
      const next = { productId, quantity: Math.min(quantity, MAX_QUANTITY) };
      if (quantity < 1) return items.filter((item) => item.productId !== productId);
      return items.some((item) => item.productId === productId)
        ? items.map((item) => (item.productId === productId ? next : item))
        : [...items, next];
    });

  const add = (product: Product) => {
    const current = cart.find((item) => item.productId === product.id)?.quantity ?? 0;
    setQuantity(product.id, Math.min(current + 1, product.stock));
  };

  return (
    <Context.Provider value={{ user, setUser, cart, setQuantity, add, clearCart: () => setCart([]) }}>
      {children}
    </Context.Provider>
  );
}
