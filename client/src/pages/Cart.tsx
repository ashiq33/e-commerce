import { useQuery } from '@tanstack/react-query';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Img } from '@/components/Img';
import { OrderSummary } from '@/components/OrderSummary';
import { Badge, Button, buttonVariants, Select, Skeleton } from '@/components/ui';
import { useCart } from '@/context/CartContext';
import { api } from '@/lib/api';
import { formatBDT } from '@/lib/format';
import { useSeo } from '@/lib/seo';
import type { CartLine, CartPreview, ProductDetail } from '@/types';

function VariantChanger({ line }: { line: CartLine }) {
  const { replaceVariant } = useCart();
  const { data } = useQuery({ queryKey: ['product', line.slug], queryFn: () => api<{ product: ProductDetail }>(`/products/${line.slug}`).then((r) => r.product), enabled: !!line.slug, staleTime: 60_000 });
  if (!data || data.variants.length < 2) return null;
  return (
    <Select aria-label="Change size or color" className="mt-2 h-9 max-w-[220px] text-xs" value={line.variantId} onChange={(e) => replaceVariant(line.variantId, e.target.value)}>
      {data.variants.map((v) => (
        <option key={v.id} value={v.id} disabled={!v.available && v.id !== line.variantId}>
          {[v.sizeLabel, v.color?.name].filter(Boolean).join(' / ') || 'Standard'}{!v.available ? ' (sold out)' : ''}
        </option>
      ))}
    </Select>
  );
}

export default function Cart() {
  const { items, setQuantity, remove } = useCart();
  useSeo({ title: 'Your cart', noindex: true });
  const [fixing, setFixing] = useState(false);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['cart-preview', items],
    queryFn: () => api<CartPreview>('/cart/validate', { method: 'POST', body: { items } }),
    enabled: items.length > 0,
    placeholderData: (prev) => prev,
  });

  const fixIssues = () => {
    if (!data) return;
    setFixing(true);
    for (const l of data.lines) {
      if (!l.issue) continue;
      if (l.stock > 0 && l.productId) setQuantity(l.variantId, l.stock);
      else remove(l.variantId);
    }
    setFixing(false);
  };

  if (items.length === 0) {
    return (
      <div className="container-x py-24 text-center">
        <h1 className="text-4xl">Your cart is empty</h1>
        <p className="mt-2 text-charcoal/60">Find something you love.</p>
        <Link to="/products" className={buttonVariants({ className: 'mt-6' })}>Continue shopping</Link>
      </div>
    );
  }

  return (
    <div className="container-x py-10">
      <h1 className="mb-8 text-4xl font-semibold">Your cart</h1>
      {isError && <p className="mb-4 text-red-700">We couldn't refresh your cart. Please check your connection.</p>}
      <div className="grid gap-10 lg:grid-cols-[1fr_360px]">
        <ul className="divide-y divide-charcoal/10 border-y border-charcoal/10">
          {isLoading && <li className="py-6"><Skeleton className="h-28" /></li>}
          {data?.lines.map((l) => (
            <li key={l.variantId} className="flex gap-4 py-5">
              <Link to={l.slug ? `/product/${l.slug}` : '#'} className="h-28 w-24 shrink-0 overflow-hidden bg-beige"><Img src={l.image} alt={l.name ?? ''} width={160} /></Link>
              <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate font-medium">{l.name ?? 'Unavailable item'}</p>
                      {l.isPreOrder && <Badge className="bg-charcoal text-gold">Pre-Order</Badge>}
                    </div>
                    <p className="text-xs text-charcoal/60">{[l.sizeLabel && `Size ${l.sizeLabel}`, l.colorName].filter(Boolean).join(' · ')}</p>
                    <p className="mt-1 text-sm">{formatBDT(l.unitPrice)}</p>
                  </div>
                  <p className="font-medium">{formatBDT(l.lineTotal)}</p>
                </div>
                {l.slug && <VariantChanger line={l} />}
                {l.issue && <p role="alert" className="mt-2 text-sm text-red-700">{l.issue}</p>}
                <div className="mt-auto flex items-center justify-between pt-3">
                  <div className="flex items-center border border-charcoal/30">
                    <button className="p-2" aria-label="Decrease quantity" onClick={() => setQuantity(l.variantId, l.quantity - 1)} disabled={l.quantity <= 1}><Minus className="h-4 w-4" /></button>
                    <span className="w-8 text-center text-sm">{l.quantity}</span>
                    <button className="p-2" aria-label="Increase quantity" onClick={() => setQuantity(l.variantId, l.quantity + 1)} disabled={l.quantity >= (l.isPreOrder ? 20 : Math.min(20, l.stock || 20))}><Plus className="h-4 w-4" /></button>
                  </div>
                  <button className="flex items-center gap-1 text-sm text-charcoal/60 hover:text-red-700" onClick={() => remove(l.variantId)}><Trash2 className="h-4 w-4" /> Remove</button>
                </div>
              </div>
            </li>
          ))}
        </ul>

        <aside className="h-fit space-y-4 bg-white p-6">
          <h2 className="text-2xl">Summary</h2>
          {data && <OrderSummary preview={data} />}
          {data && !data.ok && <Button variant="outline" className="w-full" onClick={fixIssues} disabled={fixing}>Fix cart issues automatically</Button>}
          {data?.ok ? <Link to="/checkout" className={buttonVariants({ size: 'lg', className: 'w-full' })}>Checkout</Link> : <Button size="lg" className="w-full" disabled>Checkout</Button>}
          <p className="text-xs text-charcoal/50">Delivery is calculated at checkout (৳80 inside Chittagong, ৳150 outside). Pre-order items require 50% advance payment via bKash.</p>
          <Link to="/products" className="block text-center text-sm underline">Continue shopping</Link>
        </aside>
      </div>
    </div>
  );
}
