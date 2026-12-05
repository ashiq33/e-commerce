import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate } from 'react-router-dom';
import { OrderDetails } from '@/components/OrderTimeline';
import { Button } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { api, errorMessage } from '@/lib/api';
import { useSeo } from '@/lib/seo';
import type { TrackedOrder } from '@/types';

export default function Account() {
  useSeo({ title: 'My account', noindex: true });
  const { user, loading, logout } = useAuth();
  const qc = useQueryClient();
  const orders = useQuery({ queryKey: ['my-orders'], queryFn: () => api<{ orders: TrackedOrder[] }>('/account/orders').then((r) => r.orders), enabled: user?.role === 'CUSTOMER' });
  const cancel = useMutation({ mutationFn: (n: string) => api(`/account/orders/${n}/cancel`, { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['my-orders'] }) });

  if (loading) return <div className="container-x py-20 text-center text-charcoal/50">Loading…</div>;
  if (!user) return <Navigate to="/login" state={{ from: '/account' }} replace />;

  return (
    <div className="container-x max-w-3xl py-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-4xl font-semibold">My account</h1><p className="mt-1 text-sm text-charcoal/70">{user.name}{user.phone ? ` · ${user.phone}` : ''}</p></div>
        <Button variant="outline" onClick={() => logout()}>Sign out</Button>
      </div>

      {user.role !== 'CUSTOMER' ? (
        <p className="mt-10 bg-white p-6 text-sm">You are signed in as staff ({user.role.replace('_', ' ').toLowerCase()}). <Link to="/admin" className="ml-1 underline">Open the admin dashboard</Link></p>
      ) : (
        <section className="mt-10">
          <h2 className="mb-4 text-2xl">My orders</h2>
          {orders.isLoading && <p className="text-charcoal/60">Loading…</p>}
          {orders.data?.length === 0 && <p className="text-charcoal/60">You have not placed any orders yet.</p>}
          {cancel.isError && <p role="alert" className="mb-3 text-sm text-red-700">{errorMessage(cancel.error)}</p>}
          <div className="space-y-6">
            {orders.data?.map((o) => (
              <div key={o.orderNumber}>
                <OrderDetails order={o} />
                {o.status === 'PENDING' && <Button variant="outline" size="sm" className="mt-2" disabled={cancel.isPending} onClick={() => confirm('Cancel this order?') && cancel.mutate(o.orderNumber)}>Cancel order</Button>}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
