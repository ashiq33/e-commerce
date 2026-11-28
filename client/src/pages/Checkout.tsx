import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { Img } from '@/components/Img';
import { OrderSummary } from '@/components/OrderSummary';
import { Button, FieldError, Input, Label, Select, Textarea } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import { api, errorMessage } from '@/lib/api';
import { DIVISION_LIST, DISTRICTS } from '@/lib/bangladesh';
import { formatBDT } from '@/lib/format';
import { useSeo } from '@/lib/seo';
import type { CartPreview } from '@/types';

const schema = z.object({
  fullName: z.string().trim().min(2, 'Please enter your full name'),
  phone: z.string().trim().refine((v) => /^(?:\+?88)?01[3-9]\d{8}$/.test(v.replace(/[\s-]/g, '')), 'Enter a valid mobile number, e.g. 01712345678'),
  email: z.string().trim().email('Enter a valid email').or(z.literal('')).optional(),
  division: z.string().min(1, 'Select your division'),
  district: z.string().min(1, 'Select your district'),
  upazila: z.string().trim().min(2, 'Enter your upazila / thana'),
  address: z.string().trim().min(5, 'Enter your full address'),
  instructions: z.string().max(300).optional(),
  paymentMethod: z.string().min(1),
});
type FormValues = z.infer<typeof schema>;

export default function Checkout() {
  useSeo({ title: 'Checkout', noindex: true });
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const { items: cartItems, clear } = useCart();
  const { user } = useAuth();

  // "Buy now" checks out just one variant and leaves the cart alone.
  const buyId = sp.get('buy');
  const buyQty = Math.max(1, Math.min(20, Number(sp.get('qty') ?? 1) || 1));
  const items = buyId ? [{ variantId: buyId, quantity: buyQty }] : cartItems;

  const { data: config } = useQuery({ queryKey: ['checkout-config'], queryFn: () => api<{ paymentMethods: { key: string; label: string }[] }>('/checkout/config') });
  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { paymentMethod: 'COD', division: '', district: '' } });
  const { register, handleSubmit, watch, setValue, formState: { errors } } = form;
  const division = watch('division');
  const district = watch('district');

  useEffect(() => { if (user) { setValue('fullName', user.name); if (user.phone) setValue('phone', user.phone); if (user.email) setValue('email', user.email); } }, [user, setValue]);
  useEffect(() => { setValue('district', ''); }, [division, setValue]);

  const [couponInput, setCouponInput] = useState('');
  const [coupon, setCoupon] = useState('');
  const preview = useQuery({
    queryKey: ['checkout-preview', items, district, coupon],
    queryFn: () => api<CartPreview>('/cart/validate', { method: 'POST', body: { items, district: district || undefined, couponCode: coupon || undefined } }),
    enabled: items.length > 0,
    placeholderData: (prev) => prev,
  });

  const place = useMutation({
    mutationFn: (v: FormValues) => api<{ order: { orderNumber: string; total: string } }>('/orders', {
      method: 'POST',
      body: {
        items,
        paymentMethod: v.paymentMethod,
        couponCode: preview.data?.couponCode || undefined,
        customer: { fullName: v.fullName, phone: v.phone, email: v.email || undefined, division: v.division, district: v.district, upazila: v.upazila, address: v.address, instructions: v.instructions || undefined },
      },
    }),
    onSuccess: (r) => {
      if (!buyId) clear();
      nav(`/order-success/${r.order.orderNumber}`, { replace: true, state: { total: r.order.total } });
    },
  });

  if (items.length === 0) {
    return <div className="container-x py-24 text-center"><h1 className="text-3xl">Nothing to check out</h1><Link to="/products" className="mt-4 inline-block underline">Continue shopping</Link></div>;
  }

  const p = preview.data;
  const blocked = !p || !p.ok;

  return (
    <div className="container-x py-10">
      <h1 className="mb-8 text-4xl font-semibold">Checkout</h1>
      <form onSubmit={handleSubmit((v) => place.mutate(v))} className="grid gap-10 lg:grid-cols-[1fr_380px]" noValidate>
        <div className="space-y-10">
          <section>
            <h2 className="mb-4 text-2xl">Delivery details</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div><Label htmlFor="fullName">Full name</Label><Input id="fullName" autoComplete="name" {...register('fullName')} /><FieldError message={errors.fullName?.message} /></div>
              <div><Label htmlFor="phone">Phone number</Label><Input id="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="01XXXXXXXXX" {...register('phone')} /><FieldError message={errors.phone?.message} /></div>
              <div className="sm:col-span-2"><Label htmlFor="email">Email (optional)</Label><Input id="email" type="email" autoComplete="email" {...register('email')} /><FieldError message={errors.email?.message} /></div>
              <div><Label htmlFor="division">Division</Label><Select id="division" {...register('division')}><option value="">Select…</option>{DIVISION_LIST.map((d) => <option key={d}>{d}</option>)}</Select><FieldError message={errors.division?.message} /></div>
              <div><Label htmlFor="district">District</Label><Select id="district" disabled={!division} {...register('district')}><option value="">Select…</option>{(DISTRICTS[division] ?? []).map((d) => <option key={d}>{d}</option>)}</Select><FieldError message={errors.district?.message} /></div>
              <div className="sm:col-span-2"><Label htmlFor="upazila">Upazila / Thana</Label><Input id="upazila" {...register('upazila')} /><FieldError message={errors.upazila?.message} /></div>
              <div className="sm:col-span-2"><Label htmlFor="address">Detailed address</Label><Textarea id="address" autoComplete="street-address" placeholder="House, road, area, landmark" {...register('address')} /><FieldError message={errors.address?.message} /></div>
              <div className="sm:col-span-2"><Label htmlFor="instructions">Delivery instructions (optional)</Label><Textarea id="instructions" {...register('instructions')} /></div>
            </div>
          </section>

          <section>
            <h2 className="mb-4 text-2xl">Payment</h2>
            <div className="space-y-2">
              {(config?.paymentMethods ?? [{ key: 'COD', label: 'Cash on Delivery' }]).map((m) => (
                <label key={m.key} className="flex cursor-pointer items-center gap-3 border border-charcoal/30 bg-white p-4 has-[:checked]:border-gold">
                  <input type="radio" value={m.key} {...register('paymentMethod')} /> <span>{m.label}</span>
                </label>
              ))}
            </div>
            <p className="mt-2 text-xs text-charcoal/60">Pay in cash when your order arrives.</p>
          </section>
        </div>

        <aside className="h-fit space-y-4 bg-white p-6">
          <h2 className="text-2xl">Your order</h2>
          <ul className="space-y-3">
            {p?.lines.map((l) => (
              <li key={l.variantId} className="flex gap-3 text-sm">
                <div className="h-16 w-12 shrink-0 overflow-hidden bg-beige"><Img src={l.image} alt="" width={100} /></div>
                <div className="min-w-0 flex-1"><p className="truncate">{l.name ?? 'Unavailable item'} × {l.quantity}</p><p className="text-xs text-charcoal/60">{[l.sizeLabel, l.colorName].filter(Boolean).join(' · ')}</p>{l.issue && <p role="alert" className="text-xs text-red-700">{l.issue}</p>}</div>
                <p>{formatBDT(l.lineTotal)}</p>
              </li>
            ))}
          </ul>

          <div>
            <Label htmlFor="coupon">Coupon code</Label>
            <div className="flex gap-2"><Input id="coupon" value={couponInput} onChange={(e) => setCouponInput(e.target.value)} /><Button variant="outline" onClick={() => setCoupon(couponInput.trim())}>Apply</Button></div>
            {p?.couponError && <p role="alert" className="mt-1 text-xs text-red-700">{p.couponError}</p>}
            {p?.couponCode && <p className="mt-1 text-xs text-green-700">Coupon applied.</p>}
          </div>

          {p && <OrderSummary preview={p} />}
          {!district && <p className="text-xs text-charcoal/60">Select your district to see the exact delivery charge.</p>}
          {p && !p.ok && <p role="alert" className="text-sm text-red-700">Some items need attention. {buyId ? 'Choose a different size or quantity.' : <Link to="/cart" className="underline">Review your cart</Link>}</p>}
          {place.isError && <p role="alert" className="text-sm text-red-700">{errorMessage(place.error)}</p>}
          <Button type="submit" size="lg" className="w-full" disabled={blocked || place.isPending}>{place.isPending ? 'Placing order…' : `Place order${p ? ' · ' + formatBDT(p.total) : ''}`}</Button>
        </aside>
      </form>
    </div>
  );
}
