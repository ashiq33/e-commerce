import { Menu, Search, ShoppingBag, User, X } from 'lucide-react';
import { Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Analytics } from '@/components/Analytics';
import { Newsletter } from '@/components/Newsletter';
import { SearchBox } from '@/components/SearchBox';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import { useNavigation, useSettings } from '@/hooks/queries';
import { cn } from '@/lib/utils';

function Logo({ className }: { className?: string }) {
  const { data } = useSettings();
  if (data?.logoUrl) return <img src={data.logoUrl} alt={data.storeName} className={cn('h-9 w-auto', className)} />;
  return <span className={cn('font-display text-xl font-semibold uppercase tracking-brand sm:text-2xl', className)}>{data?.storeName ?? 'Lavish Things'}</span>;
}

function Header() {
  const { data: nav } = useNavigation();
  const { count } = useCart();
  const { user } = useAuth();
  const [menu, setMenu] = useState(false);
  const [mobileSearch, setMobileSearch] = useState(false);
  const loc = useLocation();

  useEffect(() => {
    setMenu(false);
    setMobileSearch(false);
  }, [loc.pathname, loc.search]);

  useEffect(() => {
    if (!menu) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  const link = ({ isActive }: { isActive: boolean }) => cn('relative py-2 text-sm tracking-wide hover:text-gold-dark', isActive && 'text-gold-dark');
  const links = (
    <>
      <NavLink to="/" end className={link} onClick={() => setMenu(false)}>Home</NavLink>
      <NavLink to="/products" end className={link} onClick={() => setMenu(false)}>All Products</NavLink>
      {nav?.categories.map((c) => <NavLink key={c.id} to={`/category/${c.slug}`} className={link} onClick={() => setMenu(false)}>{c.name}</NavLink>)}
      {nav?.links.map((l) => <NavLink key={l.id} to={l.href} className={link} onClick={() => setMenu(false)}>{l.label}</NavLink>)}
    </>
  );

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-charcoal/10 bg-ivory/95 backdrop-blur">
        <div className="container-x flex h-16 items-center gap-4">
          <button type="button" className="p-1 lg:hidden" aria-label="Open menu" aria-expanded={menu} onClick={() => setMenu(true)}><Menu className="h-6 w-6" /></button>
          <Link to="/" aria-label="Home"><Logo /></Link>
          <SearchBox className="mx-auto hidden max-w-xl flex-1 lg:block" />
          <div className="ml-auto flex items-center gap-1 sm:gap-3">
            <button type="button" className="p-2 lg:hidden" aria-label="Search" onClick={() => setMobileSearch((v) => !v)}><Search className="h-5 w-5" /></button>
            <Link to={user ? '/account' : '/login'} className="p-2" aria-label={user ? 'My account' : 'Sign in'}><User className="h-5 w-5" /></Link>
            <Link to="/cart" className="relative p-2" aria-label={`Cart, ${count} items`}>
              <ShoppingBag className="h-5 w-5" />
              {count > 0 && <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-gold px-1 text-[10px] font-semibold text-charcoal">{count}</span>}
            </Link>
          </div>
        </div>
        {mobileSearch && <div className="container-x pb-3 lg:hidden"><SearchBox onDone={() => setMobileSearch(false)} /></div>}
        <nav className="container-x hidden items-center justify-center gap-7 pb-1 lg:flex" aria-label="Main">{links}</nav>
      </header>

      {menu && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Mobile navigation">
          <div className="fixed inset-0 bg-charcoal/50" onClick={() => setMenu(false)} />
          <div className="fixed left-0 top-0 flex h-[100dvh] w-72 max-w-[85vw] flex-col gap-1 overflow-y-auto bg-ivory p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <span className="font-display text-lg font-semibold uppercase tracking-brand">Menu</span>
              <button type="button" className="p-1" aria-label="Close menu" onClick={() => setMenu(false)}><X className="h-6 w-6" /></button>
            </div>
            <div className="flex flex-col gap-1 text-base [&_a]:py-2">{links}</div>
            <hr className="my-3 border-charcoal/10" />
            <NavLink to={user ? '/account' : '/login'} className={link} onClick={() => setMenu(false)}>{user ? 'My Account' : 'Sign in'}</NavLink>
            {user && user.role !== 'CUSTOMER' && (
              <NavLink to="/admin" className={link} onClick={() => setMenu(false)}>Admin Dashboard</NavLink>
            )}
            <NavLink to="/cart" className={link} onClick={() => setMenu(false)}>Cart ({count})</NavLink>
            <NavLink to="/track-order" className={link} onClick={() => setMenu(false)}>Track order</NavLink>
          </div>
        </div>
      )}
    </>
  );
}

function Footer() {
  const { data: s } = useSettings();
  const socials = [['Facebook', s?.facebookUrl], ['Instagram', s?.instagramUrl], ['YouTube', s?.youtubeUrl], ['TikTok', s?.tiktokUrl]].filter(([, u]) => u) as [string, string][];
  return (
    <footer className="mt-16 bg-charcoal text-ivory">
      <div className="container-x grid gap-10 py-14 md:grid-cols-4">
        <div className="md:col-span-1">
          <p className="font-display text-2xl uppercase tracking-brand">{s?.storeName ?? 'Lavish Things'}</p>
          <p className="mt-3 text-sm text-ivory/70">{s?.tagline ?? 'Clothing, footwear, bags & accessories'}</p>
        </div>
        <div className="text-sm text-ivory/80">
          <p className="mb-3 text-xs uppercase tracking-widest text-gold">Contact</p>
          <ul className="space-y-1">
            {s?.address && <li>{s.address}</li>}
            {s?.phone && <li><a href={`tel:${s.phone}`} className="hover:text-gold">{s.phone}</a></li>}
            {s?.whatsapp && <li>WhatsApp: {s.whatsapp}</li>}
            {s?.email && <li><a href={`mailto:${s.email}`} className="hover:text-gold">{s.email}</a></li>}
          </ul>
        </div>
        <div className="text-sm text-ivory/80">
          <p className="mb-3 text-xs uppercase tracking-widest text-gold">Shop</p>
          <ul className="space-y-1">
            <li><Link to="/products" className="hover:text-gold">All products</Link></li>
            <li><Link to="/new-arrivals" className="hover:text-gold">New arrivals</Link></li>
            <li><Link to="/offers" className="hover:text-gold">Offers</Link></li>
            <li><Link to="/track-order" className="hover:text-gold">Track your order</Link></li>
            <li><Link to="/account" className="hover:text-gold">My account</Link></li>
          </ul>
          {socials.length > 0 && <ul className="mt-4 flex flex-wrap gap-3">{socials.map(([n, u]) => <li key={n}><a href={u} target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:text-gold hover:underline">{n}</a></li>)}</ul>}
        </div>
        <div>
          <p className="mb-3 text-xs uppercase tracking-widest text-gold">Newsletter</p>
          <p className="mb-3 text-sm text-ivory/70">New arrivals and offers, straight to your inbox.</p>
          <Newsletter dark />
        </div>
      </div>
      <div className="border-t border-ivory/10 py-4 text-center text-xs text-ivory/50">© {new Date().getFullYear()} {s?.storeName ?? 'Lavish Things'}. All rights reserved.</div>
    </footer>
  );
}

export default function Layout() {
  const { data: s } = useSettings();
  const loc = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [loc.pathname]);
  useEffect(() => {
    if (s?.faviconUrl) {
      let l = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
      if (!l) { l = document.createElement('link'); l.rel = 'icon'; document.head.appendChild(l); }
      l.href = s.faviconUrl;
    }
  }, [s?.faviconUrl]);

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-gold focus:p-2">Skip to content</a>
      {s?.announcementActive && s.announcementText && <div className="bg-charcoal px-4 py-2 text-center text-xs tracking-wide text-ivory">{s.announcementText}</div>}
      <Header />
      <main id="main" className="flex-1">
        <Suspense fallback={<div className="container-x py-24 text-center text-charcoal/50">Loading...</div>}>
          <Outlet />
        </Suspense>
      </main>
      <Footer />
      <Analytics />
    </div>
  );
}
