import { BarChart3, Bot, Boxes, ClipboardList, FileText, FolderTree, LayoutDashboard, LogOut, Megaphone, Menu, Package, Settings as Cog, ShieldCheck, Users, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useSeo } from '@/lib/seo';
import { cn } from '@/lib/utils';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Products = lazy(() => import('./pages/Products'));
const ProductEditor = lazy(() => import('./pages/ProductEditor'));
const SourcingAgent = lazy(() => import('./pages/SourcingAgent'));
const Inventory = lazy(() => import('./pages/Inventory'));
const Orders = lazy(() => import('./pages/Orders'));
const OrderDetail = lazy(() => import('./pages/OrderDetail'));
const Customers = lazy(() => import('./pages/Customers'));
const Catalog = lazy(() => import('./pages/Catalog'));
const Content = lazy(() => import('./pages/Content'));
const Settings = lazy(() => import('./pages/Settings'));
const Staff = lazy(() => import('./pages/Staff'));
const Audit = lazy(() => import('./pages/Audit'));

const NAV = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, perm: 'reports:read', end: true },
  { to: '/admin/orders', label: 'Orders', icon: ClipboardList, perm: 'orders:read' },
  { to: '/admin/products', label: 'Products', icon: Package, perm: 'products:read' },
  { to: '/admin/sourcing-agent', label: 'Sourcing Agent', icon: Bot, perm: 'products:read' },
  { to: '/admin/inventory', label: 'Inventory', icon: Boxes, perm: 'inventory:read' },
  { to: '/admin/customers', label: 'Customers', icon: Users, perm: 'customers:read' },
  { to: '/admin/catalog', label: 'Categories & sizes', icon: FolderTree, perm: 'products:read' },
  { to: '/admin/content', label: 'Banners & coupons', icon: Megaphone, perm: 'settings:write' },
  { to: '/admin/settings', label: 'Store settings', icon: Cog, perm: 'settings:write' },
  { to: '/admin/staff', label: 'Staff', icon: ShieldCheck, perm: 'users:manage' },
  { to: '/admin/audit', label: 'Audit log', icon: FileText, perm: 'audit:read' },
];

export const useCan = () => {
  const { user } = useAuth();
  return (perm: string) => !!user && user.role !== 'CUSTOMER' && (user.role === 'SUPER_ADMIN' || user.permissions.includes(perm));
};

function Forbidden() {
  return <div className="p-10 text-center"><BarChart3 className="mx-auto mb-3 h-8 w-8 text-charcoal/40" /><h1 className="font-sans text-xl font-semibold">No access</h1><p className="mt-1 text-sm text-charcoal/60">Your role does not include this section.</p></div>;
}

export default function AdminApp() {
  const { user, loading, logout } = useAuth();
  const can = useCan();
  const loc = useLocation();
  const [open, setOpen] = useState(false);
  useSeo({ title: 'Admin | Lavish Things', noindex: true });
  useEffect(() => setOpen(false), [loc.pathname]);

  if (loading) return <div className="p-20 text-center text-charcoal/50">Loading…</div>;
  if (!user) return <Navigate to="/login" state={{ from: loc.pathname }} replace />;
  if (user.role === 'CUSTOMER') return <Navigate to="/account" replace />;

  const guard = (perm: string, el: JSX.Element) => (can(perm) ? el : <Forbidden />);
  const first = NAV.find((n) => can(n.perm));

  const sidebar = (
    <nav className="flex h-full flex-col gap-1 p-4" aria-label="Admin">
      <Link to="/" className="mb-4 font-display text-xl uppercase tracking-brand">Lavish Things</Link>
      {NAV.filter((n) => can(n.perm)).map((n) => (
        <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => cn('flex items-center gap-3 px-3 py-2 text-sm hover:bg-ivory/10', isActive && 'bg-gold text-charcoal hover:bg-gold')}><n.icon className="h-4 w-4" /> {n.label}</NavLink>
      ))}
      <div className="mt-auto border-t border-ivory/20 pt-4 text-xs">
        <p className="font-medium">{user.name}</p><p className="text-ivory/60">{user.role.replace('_', ' ')}</p>
        <button className="mt-3 flex items-center gap-2 text-ivory/80 hover:text-gold" onClick={() => logout()}><LogOut className="h-4 w-4" /> Sign out</button>
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen bg-ivory lg:flex">
      <aside className="hidden w-60 shrink-0 bg-charcoal text-ivory lg:block">{sidebar}</aside>
      <div className="flex items-center justify-between bg-charcoal px-4 py-3 text-ivory lg:hidden"><span className="font-display uppercase tracking-brand">Admin</span><button aria-label="Menu" onClick={() => setOpen(true)}><Menu className="h-6 w-6" /></button></div>
      {open && <div className="fixed inset-0 z-40 lg:hidden"><div className="absolute inset-0 bg-charcoal/60" onClick={() => setOpen(false)} /><div className="absolute left-0 top-0 h-full w-64 bg-charcoal text-ivory"><button className="absolute right-3 top-3" aria-label="Close" onClick={() => setOpen(false)}><X className="h-5 w-5" /></button>{sidebar}</div></div>}
      <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
        <Suspense fallback={<p className="text-charcoal/50">Loading…</p>}>
          <Routes>
            <Route index element={first && first.to !== '/admin' ? <Navigate to={first.to} replace /> : guard('reports:read', <Dashboard />)} />
            <Route path="orders" element={guard('orders:read', <Orders />)} />
            <Route path="orders/:id" element={guard('orders:read', <OrderDetail />)} />
            <Route path="products" element={guard('products:read', <Products />)} />
            <Route path="products/new" element={guard('products:write', <ProductEditor />)} />
            <Route path="products/:id" element={guard('products:write', <ProductEditor />)} />
            <Route path="sourcing-agent" element={guard('products:read', <SourcingAgent />)} />
            <Route path="inventory" element={guard('inventory:read', <Inventory />)} />
            <Route path="customers" element={guard('customers:read', <Customers />)} />
            <Route path="catalog" element={guard('products:read', <Catalog />)} />
            <Route path="content" element={guard('settings:write', <Content />)} />
            <Route path="settings" element={guard('settings:write', <Settings />)} />
            <Route path="staff" element={guard('users:manage', <Staff />)} />
            <Route path="audit" element={guard('audit:read', <Audit />)} />
            <Route path="*" element={<Forbidden />} />
          </Routes>
        </Suspense>
      </main>
    </div>
  );
}
