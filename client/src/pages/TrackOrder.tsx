import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { OrderDetails } from '@/components/OrderTimeline';
import { Button, Input, Label } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useSeo } from '@/lib/seo';
import type { TrackedOrder } from '@/types';

export default function TrackOrder() {
  useSeo({ title: 'Track your order', description: 'Check the status of your order with your order number and phone number.' });
  const [orderNumber, setOrderNumber] = useState('');
  const [phone, setPhone] = useState('');
  const m = useMutation({ mutationFn: () => api<{ order: TrackedOrder }>('/orders/track', { method: 'POST', body: { orderNumber, phone } }) });

  return (
    <div className="container-x max-w-2xl py-12">
      <h1 className="text-4xl font-semibold">Track your order</h1>
      <p className="mt-2 text-sm text-charcoal/70">Enter your order number and the phone number you used at checkout.</p>
      <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="mt-6 grid gap-4 sm:grid-cols-2">
        <div><Label htmlFor="on">Order number</Label><Input id="on" placeholder="LT-241109-ABC123" value={orderNumber} onChange={(e) => setOrderNumber(e.target.value)} required /></div>
        <div><Label htmlFor="ph">Phone number</Label><Input id="ph" type="tel" placeholder="01XXXXXXXXX" value={phone} onChange={(e) => setPhone(e.target.value)} required /></div>
        <div className="sm:col-span-2"><Button type="submit" disabled={m.isPending}>{m.isPending ? 'Checking…' : 'Track order'}</Button></div>
      </form>
      {m.isError && <p role="alert" className="mt-4 text-sm text-red-700">{errorMessage(m.error)}</p>}
      {m.data && <div className="mt-8"><OrderDetails order={m.data.order} /></div>}
    </div>
  );
}
