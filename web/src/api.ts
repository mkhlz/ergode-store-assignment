export type User = { id: number; name: string; email: string; role: 'customer' | 'admin' };
export type Product = {
  id: number; name: string; description: string; category: string;
  pricePaise: number; stock: number; imageUrl: string; active: boolean;
  mrpPaise: number | null; rating: number | null; reviewCount: number;
};
export type Order = {
  id: number; status: string; createdAt: string; email: string;
  paymentMethod: 'cod' | 'online'; paymentStatus: 'pending' | 'paid';
  subtotalPaise: number; discountPaise: number; totalPaise: number; discountCode: string | null;
  shipName: string; shipPhone: string; shipAddress: string; shipCity: string; shipPincode: string;
  items: { name: string; unitPricePaise: number; quantity: number }[];
  events: { status: string; createdAt: string }[];
  nextStatus: string[];
};

export async function api<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    headers: method === 'GET' ? undefined : { 'content-type': 'application/json' },
    body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? 'Request failed');
  return data;
}

export const rupees = (paise: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', trailingZeroDisplay: 'stripIfInteger' }).format(paise / 100);
