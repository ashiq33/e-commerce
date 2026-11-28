import { CheckCircle } from 'lucide-react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { buttonVariants } from '@/components/ui';
import { formatBDT } from '@/lib/format';
import { useSeo } from '@/lib/seo';

export default function OrderSuccess() {
  const { orderNumber } = useParams();
  const { state } = useLocation() as { state: { total?: string } | null };
  useSeo({ title: 'Order placed', noindex: true });
  return (
    <div className="container-x py-20 text-center">
      <CheckCircle className="mx-auto h-14 w-14 text-gold" />
      <h1 className="mt-4 text-4xl font-semibold">Thank you for your order!</h1>
      <p className="mt-3 text-charcoal/70">Your order number is</p>
      <p className="mt-1 font-display text-3xl tracking-wider">{orderNumber}</p>
      {state?.total && <p className="mt-2 text-sm">Total to pay on delivery: <strong>{formatBDT(state.total)}</strong></p>}
      <p className="mx-auto mt-6 max-w-md text-sm text-charcoal/70">We will confirm your order shortly. Keep your order number and the phone number you used: you need both to track your order.</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link to="/track-order" className={buttonVariants()}>Track order</Link>
        <Link to="/products" className={buttonVariants({ variant: 'outline' })}>Continue shopping</Link>
      </div>
    </div>
  );
}
