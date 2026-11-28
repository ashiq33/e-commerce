import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '@/lib/api';
import { formatBDT } from '@/lib/format';
import { Card, Notice, PageHeader, StatusPill } from '../components/kit';

interface Stats {
  totalSales: string; todaySales: string; monthSales: string; totalOrders: number; pendingOrders: number; completedOrders: number;
  totalCustomers: number; totalProducts: number; lowStockProducts: number; outOfStockProducts: number; lowStockThreshold: number;
  bestSellers: { productId: string | null; name: string; unitsSold: number; revenue: string }[];
  dailySales: { day: string; total: string; orders: number }[];
  ordersByStatus: { status: string; count: number }[];
}

function SalesChart({ data }: { data: Stats['dailySales'] }) {
  const values = data.map((d) => Number(d.total)); // chart scaling only; all displayed money is formatted from the API strings
  const max = Math.max(1, ...values);
  const w = 700, h = 200, bw = w / data.length;
  return (
    <svg viewBox={`0 0 ${w} ${h + 24}`} className="h-56 w-full" role="img" aria-label="Daily sales for the last 30 days">
      {data.map((d, i) => {
        const bh = (Number(d.total) / max) * h;
        return (
          <g key={d.day}>
            <rect x={i * bw + 2} y={h - bh} width={bw - 4} height={Math.max(bh, Number(d.total) > 0 ? 2 : 0)} fill="#B69A64"><title>{`${d.day}: ${formatBDT(d.total)} (${d.orders} orders)`}</title></rect>
            {i % 5 === 0 && <text x={i * bw + bw / 2} y={h + 16} fontSize="10" textAnchor="middle" fill="#666">{d.day.slice(5)}</text>}
          </g>
        );
      })}
      <line x1="0" y1={h} x2={w} y2={h} stroke="#ccc" />
    </svg>
  );
}

export default function Dashboard() {
  const { data, isLoading, isError } = useQuery({ queryKey: ['admin', 'dashboard'], queryFn: () => api<Stats>('/admin/dashboard'), refetchInterval: 60_000 });
  if (isLoading) return <p className="text-charcoal/60">Loading dashboard…</p>;
  if (isError || !data) return <Notice>Could not load the dashboard.</Notice>;

  const cards: [string, string, string?][] = [
    ['Total sales', formatBDT(data.totalSales)], ['Today', formatBDT(data.todaySales)], ['This month', formatBDT(data.monthSales)],
    ['Total orders', String(data.totalOrders), '/admin/orders'], ['Pending orders', String(data.pendingOrders), '/admin/orders?status=PENDING'], ['Delivered', String(data.completedOrders), '/admin/orders?status=DELIVERED'],
    ['Customers', String(data.totalCustomers), '/admin/customers'], ['Products', String(data.totalProducts), '/admin/products'],
    [`Low stock (≤${data.lowStockThreshold})`, String(data.lowStockProducts), '/admin/inventory?filter=low'], ['Out of stock', String(data.outOfStockProducts), '/admin/inventory?filter=out'],
  ];
  return (
    <>
      <PageHeader title="Dashboard" sub="Sales count orders that are confirmed or later and not cancelled/returned." />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {cards.map(([label, value, to]) => {
          const inner = <Card className="h-full"><p className="text-xs uppercase tracking-wider text-charcoal/60">{label}</p><p className="mt-1 text-2xl font-semibold">{value}</p></Card>;
          return to ? <Link key={label} to={to}>{inner}</Link> : <div key={label}>{inner}</div>;
        })}
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2"><h2 className="mb-2 font-sans text-base font-semibold">Sales – last 30 days</h2><SalesChart data={data.dailySales} /></Card>
        <Card>
          <h2 className="mb-3 font-sans text-base font-semibold">Orders by status</h2>
          <ul className="space-y-2 text-sm">{data.ordersByStatus.length === 0 && <li className="text-charcoal/60">No orders yet.</li>}{data.ordersByStatus.map((s) => <li key={s.status} className="flex items-center justify-between"><StatusPill status={s.status} /><span>{s.count}</span></li>)}</ul>
        </Card>
        <Card className="xl:col-span-3">
          <h2 className="mb-3 font-sans text-base font-semibold">Best-selling products</h2>
          {data.bestSellers.length === 0 ? <p className="text-sm text-charcoal/60">Best sellers appear after the first confirmed orders.</p> : (
            <ol className="divide-y divide-charcoal/10 text-sm">{data.bestSellers.map((b, i) => <li key={b.productId ?? b.name} className="flex justify-between py-2"><span>{i + 1}. {b.name}</span><span className="text-charcoal/70">{b.unitsSold} sold · {formatBDT(b.revenue)}</span></li>)}</ol>
          )}
        </Card>
      </div>
    </>
  );
}
