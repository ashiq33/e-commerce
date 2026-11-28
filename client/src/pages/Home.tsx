import { useQuery } from '@tanstack/react-query';
import { motion, useScroll, useTransform } from 'framer-motion';
import { Star } from 'lucide-react';
import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { HeroVisual } from '@/components/HeroVisual';
import { Img } from '@/components/Img';
import { Newsletter } from '@/components/Newsletter';
import { ProductGrid } from '@/components/ProductCard';
import { Section } from '@/components/Section';
import { buttonVariants } from '@/components/ui';
import { useBanners, useBestSellers, useCategories, useProducts, useSettings } from '@/hooks/queries';
import { api } from '@/lib/api';
import { useSeo } from '@/lib/seo';
import { cn } from '@/lib/utils';

function Hero() {
  const { data: banners } = useBanners('HERO');
  const { data: s } = useSettings();
  const b = banners?.[0];
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const y = useTransform(scrollYProgress, [0, 1], [0, 80]);
  const textY = useTransform(scrollYProgress, [0, 1], [0, -30]);

  return (
    <div ref={ref} className="relative overflow-hidden bg-gradient-to-b from-ivory to-beige/60">
      <div className="container-x grid min-h-[78vh] items-center gap-6 py-10 md:grid-cols-2">
        <motion.div style={{ y: textY }} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7 }}>
          <p className="mb-4 text-xs uppercase tracking-brand text-gold-dark">{s?.storeName ?? 'Lavish Things'}</p>
          <h1 className="font-display text-5xl font-semibold leading-[1.05] sm:text-6xl lg:text-7xl">{b?.title ?? 'Dress well. Live lavishly.'}</h1>
          <p className="mt-5 max-w-md text-base text-charcoal/70">{b?.subtitle ?? s?.tagline ?? 'Clothing, footwear, bags and accessories, chosen with care.'}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to={b?.linkUrl || '/products'} className={cn(buttonVariants({ size: 'lg' }))}>{b?.buttonLabel ?? 'Shop the collection'}</Link>
            <Link to="/new-arrivals" className={cn(buttonVariants({ size: 'lg', variant: 'outline' }))}>New arrivals</Link>
          </div>
        </motion.div>
        <motion.div style={{ y }} className="relative mx-auto aspect-square w-full max-w-lg">
          <HeroVisual />
        </motion.div>
      </div>
    </div>
  );
}

function Testimonials() {
  const { data } = useQuery({
    queryKey: ['featured-reviews'],
    queryFn: () => api<{ reviews: { id: string; rating: number; title: string | null; body: string; author: string; product: string }[] }>('/reviews/featured').then((r) => r.reviews),
    staleTime: 10 * 60_000,
  });
  if (!data || data.length === 0) return null; // shown only when real, approved customer reviews exist
  return (
    <Section title="What customers say" subtitle="Testimonials">
      <div className="grid gap-6 md:grid-cols-3">
        {data.map((r) => (
          <figure key={r.id} className="bg-white p-6 shadow-sm">
            <div className="mb-3 flex gap-0.5 text-gold" aria-label={`${r.rating} out of 5 stars`}>{Array.from({ length: r.rating }).map((_, i) => <Star key={i} className="h-4 w-4 fill-current" />)}</div>
            <blockquote className="text-sm leading-relaxed">“{r.body}”</blockquote>
            <figcaption className="mt-4 text-xs text-charcoal/60">{r.author} · on {r.product}</figcaption>
          </figure>
        ))}
      </div>
    </Section>
  );
}

export default function Home() {
  const { data: s } = useSettings();
  const cats = useCategories();
  const fresh = useProducts({ isNew: true, limit: 8 });
  const featured = useProducts({ featured: true, limit: 8 });
  const offers = useProducts({ onSale: true, limit: 4 });
  const best = useBestSellers();
  const promos = useBanners('PROMO');

  useSeo({
    title: s?.seoTitle || `${s?.storeName ?? 'Lavish Things'} – Clothing, Footwear, Bags & Accessories`,
    description: s?.seoDescription || 'Shop clothing, shoes, bags and fashion accessories with delivery across Bangladesh.',
    image: s?.ogImageUrl,
    path: '/',
    jsonLd: { '@context': 'https://schema.org', '@type': 'Store', name: s?.storeName ?? 'Lavish Things', address: s?.address ?? undefined, telephone: s?.phone ?? undefined, email: s?.email ?? undefined },
  });

  return (
    <>
      <Hero />

      <Section title="New Arrivals" subtitle="Just in" href="/new-arrivals">
        <ProductGrid items={fresh.data?.items} loading={fresh.isLoading} skeletons={4} empty="New arrivals are coming soon." />
      </Section>

      {(cats.data?.length ?? 0) > 0 && (
        <Section title="Shop by Category" subtitle="Browse">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5">
            {cats.data!.map((c) => (
              <Link key={c.id} to={`/category/${c.slug}`} className="group relative block aspect-[4/5] overflow-hidden bg-beige">
                <Img src={c.imageUrl} alt={c.name} width={360} className="transition-transform duration-700 group-hover:scale-105" />
                <div className="absolute inset-0 bg-gradient-to-t from-charcoal/70 via-transparent to-transparent" />
                <span className="absolute bottom-3 left-3 right-3 font-display text-xl text-ivory">{c.name}</span>
              </Link>
            ))}
          </div>
        </Section>
      )}

      {(featured.data?.items.length ?? 0) > 0 && (
        <Section title="Featured" subtitle="Our picks" href="/products">
          <ProductGrid items={featured.data?.items} loading={featured.isLoading} skeletons={4} />
        </Section>
      )}

      {(promos.data?.length ?? 0) > 0 && (
        <div className="container-x grid gap-4 md:grid-cols-2">
          {promos.data!.map((b) => (
            <Link key={b.id} to={b.linkUrl || '/offers'} className="group relative flex min-h-[220px] items-end overflow-hidden bg-charcoal p-8 text-ivory">
              {b.imageUrl && <Img src={b.imageUrl} alt="" width={800} className="absolute inset-0 opacity-60 transition-transform duration-700 group-hover:scale-105" />}
              <div className="relative">
                <h3 className="font-display text-3xl">{b.title}</h3>
                {b.subtitle && <p className="mt-1 text-sm text-ivory/80">{b.subtitle}</p>}
                <span className="mt-3 inline-block border-b border-gold pb-0.5 text-sm text-gold">{b.buttonLabel ?? 'Shop now'}</span>
              </div>
            </Link>
          ))}
        </div>
      )}

      {(best.data?.length ?? 0) > 0 && (
        <Section title="Best Sellers" subtitle="Loved by customers" href="/products">
          <ProductGrid items={best.data?.slice(0, 4)} loading={best.isLoading} skeletons={4} />
        </Section>
      )}

      {(offers.data?.items.length ?? 0) > 0 && (
        <Section title="Special Offers" subtitle="Limited time" href="/offers">
          <ProductGrid items={offers.data?.items} loading={offers.isLoading} skeletons={4} />
        </Section>
      )}

      <Testimonials />

      <section className="mt-8 bg-beige/60 py-14">
        <div className="container-x flex flex-col items-center gap-4 text-center">
          <h2 className="section-title">Join the list</h2>
          <p className="max-w-md text-sm text-charcoal/70">Be the first to hear about new arrivals and special offers.</p>
          <Newsletter />
        </div>
      </section>
    </>
  );
}
