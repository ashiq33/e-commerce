import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { Img } from '@/components/Img';
import { OrderSummary } from '@/components/OrderSummary';
import { Badge, Button, FieldError, Input, Label, Select, Textarea } from '@/components/ui';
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
  paymentRef: z.string().trim().optional(),
});
type FormValues = z.infer<typeof schema>;

interface CheckoutConfig {
  paymentMethods: { key: string; label: string }[];
  bkashNumber: string | null;
  nagadNumber: string | null;
  rocketNumber: string | null;
  bankDetails: string | null;
  cardPaymentEnabled: boolean;
  cardInstructions: string | null;
  bkashApiEnabled: boolean;
}

export default function Checkout() {
  useSeo({ title: 'Checkout', noindex: true });
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const { items: cartItems, clear } = useCart();
  const { user } = useAuth();

  const buyId = sp.get('buy');
  const buyQty = Math.max(1, Math.min(20, Number(sp.get('qty') ?? 1) || 1));
  const items = buyId ? [{ variantId: buyId, quantity: buyQty }] : cartItems;

  const { data: config } = useQuery({
    queryKey: ['checkout-config'],
    queryFn: () => api<CheckoutConfig>('/checkout/config'),
  });
  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { paymentMethod: 'COD', division: '', district: '', paymentRef: '' } });
  const { register, handleSubmit, watch, setValue, formState: { errors } } = form;
  const division = watch('division');
  const district = watch('district');
  const paymentMethod = watch('paymentMethod');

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

  const p = preview.data;
  const methods = config?.paymentMethods ?? [{ key: 'COD', label: 'Cash on Delivery' }];
  const advanceMethods = methods.filter((m) => m.key !== 'COD');

  useEffect(() => {
    if (p?.hasPreOrder && paymentMethod === 'COD' && advanceMethods.length > 0) {
      setValue('paymentMethod', advanceMethods[0].key);
    }
  }, [p?.hasPreOrder, paymentMethod, advanceMethods, setValue]);

  const place = useMutation({
    mutationFn: (v: FormValues) => {
      const ref = v.paymentRef?.trim() || undefined;
      return api<{ order: { orderNumber: string; total: string }; redirectUrl?: string | null }>('/orders', {
        method: 'POST',
        body: {
          items,
          paymentMethod: v.paymentMethod,
          bkashTrxId: v.paymentMethod === 'BKASH' && !config?.bkashApiEnabled ? ref : undefined,
          paymentRef: v.paymentMethod !== 'COD' && !(v.paymentMethod === 'BKASH' && config?.bkashApiEnabled) ? ref : undefined,
          couponCode: preview.data?.couponCode || undefined,
          customer: { fullName: v.fullName, phone: v.phone, email: v.email || undefined, division: v.division, district: v.district, upazila: v.upazila, address: v.address, instructions: v.instructions || undefined },
        },
      });
    },
    onSuccess: (r) => {
      if (!buyId) clear();
      if (r.redirectUrl) {
        window.location.href = r.redirectUrl;
        return;
      }
      nav(`/order-success/${r.order.orderNumber}`, { replace: true, state: { total: r.order.total } });
    },
  });

  if (items.length === 0) {
    return <div className="container-x py-24 text-center"><h1 className="text-3xl">Nothing to check out</h1><Link to="/products" className="mt-4 inline-block underline">Continue shopping</Link></div>;
  }

  const hasAdvanceMethod = advanceMethods.length > 0;
  const blocked = !p || !p.ok || (p.hasPreOrder && !hasAdvanceMethod);
  const payableNow = p ? formatBDT(p.hasPreOrder ? p.advanceAmount : p.total) : '';
  const showRefBox = paymentMethod !== 'COD' && !(paymentMethod === 'BKASH' && config?.bkashApiEnabled);

  const refLabel =
    paymentMethod === 'BKASH' ? 'bKash Transaction ID (TrxID)'
      : paymentMethod === 'NAGAD' ? 'Nagad Transaction ID (TrxID)'
        : paymentMethod === 'ROCKET' ? 'Rocket Transaction ID (TrxID)'
          : paymentMethod === 'CARD' ? 'Card Payment Reference / Last 4 Digits'
            : 'Bank Transfer Reference / Slip No.';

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
              <div><Label htmlFor="division">Division</Label><Select id="division" {...register('division')}><option value="">Select…</option>{DIVISION_LIST.map((d) => <option key={d} value={d}>{d}</option>)}</Select><FieldError message={errors.division?.message} /></div>
              <div><Label htmlFor="district">District</Label><Select id="district" disabled={!division} {...register('district')}><option value="">Select…</option>{(DISTRICTS[division] ?? []).map((d) => <option key={d} value={d}>{d}</option>)}</Select><FieldError message={errors.district?.message} /></div>
              <div className="sm:col-span-2"><Label htmlFor="upazila">Upazila / Thana</Label><Input id="upazila" {...register('upazila')} /><FieldError message={errors.upazila?.message} /></div>
              <div className="sm:col-span-2"><Label htmlFor="address">Detailed address</Label><Textarea id="address" autoComplete="street-address" placeholder="House, road, area, landmark" {...register('address')} /><FieldError message={errors.address?.message} /></div>
              <div className="sm:col-span-2"><Label htmlFor="instructions">Delivery instructions (optional)</Label><Textarea id="instructions" {...register('instructions')} /></div>
            </div>
          </section>

          <section>
            <h2 className="mb-4 text-2xl">Payment</h2>
            {p?.hasPreOrder && (
              <p className="mb-3 border border-gold/50 bg-beige/60 p-3 text-xs text-charcoal">
                Your order includes a pre-order item. <strong>50% advance payment ({formatBDT(p.advanceAmount)})</strong> is required now; the remaining <strong>{formatBDT(p.dueAmount)}</strong> is Cash on Delivery. Full Cash on Delivery is only available for in-stock items.
              </p>
            )}
            <div className="space-y-2">
              {methods.map((m) => {
                const disabled = Boolean(p?.hasPreOrder && m.key === 'COD');
                return (
                  <label key={m.key} className={`flex items-center gap-3 border border-charcoal/30 bg-white p-4 has-[:checked]:border-gold ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}>
                    <input type="radio" value={m.key} disabled={disabled} {...register('paymentMethod')} />
                    <span>{m.label}{disabled ? ' (Unavailable for pre-order)' : ''}</span>
                  </label>
                );
              })}
            </div>
            {showRefBox && (
              <div className="mt-4 space-y-2 border border-charcoal/20 bg-white p-4 text-sm">
                {paymentMethod === 'BKASH' && config?.bkashNumber && <p>Send <strong>{payableNow}</strong> to bKash: <strong>{config.bkashNumber}</strong></p>}
                {paymentMethod === 'NAGAD' && config?.nagadNumber && <p>Send <strong>{payableNow}</strong> to Nagad: <strong>{config.nagadNumber}</strong></p>}
                {paymentMethod === 'ROCKET' && config?.rocketNumber && <p>Send <strong>{payableNow}</strong> to Rocket: <strong>{config.rocketNumber}</strong></p>}
                {paymentMethod === 'BANK_TRANSFER' && config?.bankDetails && (
                  <div className="space-y-1">
                    <p>Transfer <strong>{payableNow}</strong> to:</p>
                    <p className="whitespace-pre-line text-xs text-charcoal/80">{config.bankDetails}</p>
                  </div>
                )}
                {paymentMethod === 'CARD' && config?.cardInstructions && (
                  <div className="space-y-1">
                    <p>Amount: <strong>{payableNow}</strong></p>
                    <p className="whitespace-pre-line text-xs text-charcoal/80">{config.cardInstructions}</p>
                  </div>
                )}
                <div>
                  <Label htmlFor="paymentRef">{refLabel}</Label>
                  <Input id="paymentRef" placeholder="Enter Transaction ID / Reference" {...register('paymentRef')} />
                </div>
              </div>
            )}
            <p className="mt-2 text-xs text-charcoal/60">
              {paymentMethod === 'COD'
                ? 'Pay in cash when your order arrives.'
                : paymentMethod === 'BKASH' && config?.bkashApiEnabled
                  ? 'You will be redirected to bKash to complete payment.'
                  : 'Enter your Transaction ID or payment reference after sending payment.'}
            </p>
          </section>
        </div>

        <aside className="h-fit space-y-4 bg-white p-6">
          <h2 className="text-2xl">Your order</h2>
          <ul className="space-y-3">
            {p?.lines.map((l) => (
              <li key={l.variantId} className="flex gap-3 text-sm">
                <div className="h-16 w-12 shrink-0 overflow-hidden bg-beige"><Img src={l.image} alt="" width={100} /></div>
                <div className="min-w-0 flex-1">
                  <p className="truncate">{l.name ?? 'Unavailable item'} × {l.quantity}</p>
                  <p className="text-xs text-charcoal/60">{[l.sizeLabel, l.colorName].filter(Boolean).join(' · ')}</p>
                  {l.isPreOrder && <Badge className="mt-1 bg-charcoal text-gold">Pre-Order</Badge>}
                </div>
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
          {!district && <p className="text-xs text-charcoal/60">Select your district to see delivery charge (৳80 inside Chittagong, ৳150 outside).</p>}
          {p && !p.ok && <p role="alert" className="text-sm text-red-700">Some items need attention. {buyId ? 'Choose a different size or quantity.' : <Link to="/cart" className="underline">Review your cart</Link>}</p>}
          {p?.hasPreOrder && !hasAdvanceMethod && <p role="alert" className="text-sm text-red-700">No advance payment method is configured yet in Store Settings.</p>}
          {place.isError && <p role="alert" className="text-sm text-red-700">{errorMessage(place.error)}</p>}
          <Button type="submit" size="lg" className="w-full" disabled={blocked || place.isPending}>
            {place.isPending
              ? 'Placing order…'
              : p?.hasPreOrder
                ? `Pay 50% Advance (${formatBDT(p.advanceAmount)})`
                : `Place order${p ? ' · ' + formatBDT(p.total) : ''}`}
          </Button>
        </aside>
      </form>
    </div>
  );
}
