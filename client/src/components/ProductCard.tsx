import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import type { CardProduct } from '@/types';
import { Img } from './Img';
import { PriceTag } from './PriceTag';
import { Badge, Skeleton } from './ui';
import { WatermarkOverlay } from './WatermarkOverlay';

export function ProductCard({ p, index = 0 }: { p: CardProduct; index?: number }) {
  const showSoldOut = !p.inStock && !p.isPreOrder;

  return (
    <motion.article
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-40px' }}
      transition={{ duration: 0.4, delay: Math.min(index, 5) * 0.05 }}
      className="group"
    >
      <Link to={`/product/${p.slug}`} className="block">
        <div className="relative aspect-[3/4] overflow-hidden bg-beige">
          <Img
            src={p.image}
            alt={p.name}
            width={420}
            sizes="(min-width:1024px) 25vw, (min-width:640px) 33vw, 50vw"
            className="transition-opacity duration-500"
          />
          {p.secondImage && (
            <Img
              src={p.secondImage}
              alt=""
              width={420}
              sizes="(min-width:1024px) 25vw, (min-width:640px) 33vw, 50vw"
              className="absolute inset-0 opacity-0 transition-opacity duration-500 group-hover:opacity-100"
            />
          )}
          <div className={showSoldOut ? 'pointer-events-none absolute inset-x-0 bottom-7 z-10' : 'pointer-events-none absolute inset-0 z-10'}>
            <WatermarkOverlay variant="corner" />
          </div>
          <div className="absolute left-2 top-2 z-20 flex flex-col items-start gap-1">
            {p.isPreOrder && <Badge className="bg-charcoal text-gold">Pre-Order</Badge>}
            {p.isNew && <Badge>New</Badge>}
            {p.discountPercent > 0 && <Badge className="bg-gold text-charcoal">-{p.discountPercent}%</Badge>}
          </div>
          {showSoldOut && (
            <div className="absolute inset-x-0 bottom-0 z-20 bg-charcoal/80 py-1.5 text-center text-xs uppercase tracking-widest text-ivory">
              Sold out
            </div>
          )}
        </div>
        <div className="mt-3 space-y-1">
          {p.brand && <p className="text-[11px] uppercase tracking-widest text-charcoal/50">{p.brand}</p>}
          <h3 className="line-clamp-2 font-sans text-sm font-medium leading-snug group-hover:text-gold-dark">{p.name}</h3>
          <PriceTag price={p.price} regularPrice={p.regularPrice} className="text-sm" />
          {p.sizes.length > 0 && (
            <p className="flex flex-wrap gap-1 pt-1 text-[11px] text-charcoal/60" aria-label="Available sizes">
              {p.sizes.slice(0, 6).map((s) => (
                <span key={s.label} className={s.inStock ? 'border border-charcoal/30 px-1.5' : 'border border-charcoal/10 px-1.5 text-charcoal/30 line-through'}>
                  {s.label}
                </span>
              ))}
              {p.sizes.length > 6 && <span>+{p.sizes.length - 6}</span>}
            </p>
          )}
        </div>
      </Link>
    </motion.article>
  );
}

export function ProductGrid({ items, loading, skeletons = 8, empty }: { items?: CardProduct[]; loading?: boolean; skeletons?: number; empty?: string }) {
  if (loading) {
    return (
      <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: skeletons }).map((_, i) => (
          <div key={i}>
            <Skeleton className="aspect-[3/4]" />
            <Skeleton className="mt-3 h-4 w-3/4" />
            <Skeleton className="mt-2 h-4 w-1/3" />
          </div>
        ))}
      </div>
    );
  }
  if (!items || items.length === 0) return <p className="py-12 text-center text-charcoal/60">{empty ?? 'No products found.'}</p>;
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
      {items.map((p, i) => <ProductCard key={p.id} p={p} index={i} />)}
    </div>
  );
}
