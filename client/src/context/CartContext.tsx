import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { readList, writeList } from '@/lib/storage';
import { useAuth } from './AuthContext';

// The cart only remembers WHICH variants and HOW MANY. Names, prices and stock always come fresh from
// the server (POST /cart/validate), so a customer can never check out with an outdated or edited price.
export interface CartItem {
  variantId: string;
  quantity: number;
}
const KEY = 'lt_cart_v1';
const MAX_QTY = 20;

interface CartValue {
  items: CartItem[];
  count: number;
  add: (variantId: string, quantity?: number) => void;
  setQuantity: (variantId: string, quantity: number) => void;
  remove: (variantId: string) => void;
  replaceVariant: (oldId: string, newId: string) => void;
  clear: () => void;
}
const Ctx = createContext<CartValue | null>(null);

function merge(a: CartItem[], b: CartItem[]): CartItem[] {
  const map = new Map<string, number>();
  for (const it of [...a, ...b]) map.set(it.variantId, Math.min(MAX_QTY, Math.max(map.get(it.variantId) ?? 0, it.quantity)));
  return [...map.entries()].map(([variantId, quantity]) => ({ variantId, quantity }));
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>(() => readList<CartItem>(KEY).filter((i) => i && typeof i.variantId === 'string' && i.quantity > 0));
  const { user } = useAuth();
  const syncedFor = useRef<string | null>(null);

  useEffect(() => writeList(KEY, items), [items]);

  // Signed-in customers: merge the saved server cart once, then keep it updated.
  useEffect(() => {
    if (!user || user.role !== 'CUSTOMER') {
      syncedFor.current = null;
      return;
    }
    if (syncedFor.current === user.id) return;
    syncedFor.current = user.id;
    api<{ items: CartItem[] }>('/account/cart').then((r) => setItems((prev) => merge(prev, r.items))).catch(() => undefined);
  }, [user]);

  useEffect(() => {
    if (!user || syncedFor.current !== user.id) return;
    const t = setTimeout(() => api('/account/cart', { method: 'PUT', body: { items } }).catch(() => undefined), 800);
    return () => clearTimeout(t);
  }, [items, user]);

  const add = useCallback((variantId: string, quantity = 1) => setItems((p) => {
    const found = p.find((i) => i.variantId === variantId);
    return found ? p.map((i) => (i.variantId === variantId ? { ...i, quantity: Math.min(MAX_QTY, i.quantity + quantity) } : i)) : [...p, { variantId, quantity: Math.min(MAX_QTY, quantity) }];
  }), []);
  const setQuantity = useCallback((variantId: string, quantity: number) => setItems((p) => p.map((i) => (i.variantId === variantId ? { ...i, quantity: Math.max(1, Math.min(MAX_QTY, quantity)) } : i))), []);
  const remove = useCallback((variantId: string) => setItems((p) => p.filter((i) => i.variantId !== variantId)), []);
  const replaceVariant = useCallback((oldId: string, newId: string) => setItems((p) => {
    const old = p.find((i) => i.variantId === oldId);
    if (!old || oldId === newId) return p;
    return merge(p.filter((i) => i.variantId !== oldId), [{ variantId: newId, quantity: old.quantity }]);
  }), []);
  const clear = useCallback(() => setItems([]), []);

  const value = useMemo(() => ({ items, count: items.reduce((s, i) => s + i.quantity, 0), add, setQuantity, remove, replaceVariant, clear }), [items, add, setQuantity, remove, replaceVariant, clear]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useCart must be used inside CartProvider');
  return v;
}
