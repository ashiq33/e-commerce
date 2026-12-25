import { useQuery } from '@tanstack/react-query';
import { Check, ChevronLeft, ChevronRight, Download, Maximize2, Minus, Plus, Star, Truck, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Img } from '@/components/Img';
import { PriceTag } from '@/components/PriceTag';
import { ProductGrid } from '@/components/ProductCard';
import { Badge, Button, Skeleton } from '@/components/ui';
import { WatermarkOverlay } from '@/components/WatermarkOverlay';
import { useCart } from '@/context/CartContext';
import { useSettings } from '@/hooks/queries';
import { readViewed, rememberViewed } from '@/hooks/useRecent';
import { api } from '@/lib/api';
import { cloudinaryUrl } from '@/lib/cloudinary';
import { formatBDT } from '@/lib/format';
import { useSeo } from '@/lib/seo';
import { cn } from '@/lib/utils';
import type { CardProduct, ProductDetail as Product } from '@/types';

const isSizeChartImage = (alt?: string | null) => /\bsize\b/i.test(alt ?? '');

function OriginalLightbox({
  src,
  alt,
  onClose,
}: {
  src: string;
  alt: string;
  onClose: () => void;
}) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      className="fixed inset-0 z-50 flex flex-col bg-black/90 p-3 sm:p-6"
      onClick={onClose}
    >
      <div className="mb-3 flex items-center justify-between gap-3 text-white" onClick={(e) => e.stopPropagation()}>
        <p className="truncate text-sm font-medium">{alt}</p>
        <div className="flex shrink-0 items-center gap-2">
          <a
            href={src}
            target="_blank"
            rel="noopener noreferrer"
            download
            className="inline-flex items-center gap-1.5 rounded bg-white/15 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-white/25"
          >
            <Download className="h-3.5 w-3.5" /> Save original
          </a>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-full bg-white/15 p-1.5 text-white transition hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto" onClick={(e) => e.stopPropagation()}>
        <img src={src} alt={alt} className="max-h-full max-w-full object-contain" />
      </div>
    </div>
  );
}

function ProductGallery({
  images,
  alt,
  index,
  onChange,
}: {
  images: { id: string; url: string; alt: string | null }[];
  alt: string;
  index: number;
  onChange: (next: number) => void;
}) {
  const [zoom, setZoom] = useState(false);
  const [origin, setOrigin] = useState('50% 50%');
  const [dragOffset, setDragOffset] = useState(0);
  const touchStartX = useRef<number | null>(null);
  const touchMoved = useRef(false);
  const count = images.length;

  useEffect(() => {
    setZoom(false);
    setDragOffset(0);
  }, [index, count]);

  const prev = () => {
    if (count <= 1) return;
    onChange((index - 1 + count) % count);
  };

  const next = () => {
    if (count <= 1) return;
    onChange((index + 1) % count);
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (count <= 1) return;
    touchStartX.current = e.touches[0].clientX;
    touchMoved.current = false;
    setZoom(false);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartX.current === null || count <= 1) return;
    const dx = e.touches[0].clientX - touchStartX.current;
    if (Math.abs(dx) > 8) touchMoved.current = true;
    setDragOffset(dx);
  };

  const handleTouchEnd = () => {
    if (touchStartX.current === null) return;
    const threshold = 45;
    if (dragOffset < -threshold) next();
    else if (dragOffset > threshold) prev();
    touchStartX.current = null;
    setDragOffset(0);
  };

  if (count === 0) {
    return (
      <div className="min-w-0 w-full max-w-full">
        <div className="aspect-[3/4] w-full overflow-hidden bg-beige">
          <Img src={null} alt={alt} />
        </div>
      </div>
    );
  }

  return (
    <div className="min-w-0 w-full max-w-full select-none">
      <div
        role="region"
        aria-label="Product images"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') prev();
          if (e.key === 'ArrowRight') next();
        }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        className="group relative aspect-[3/4] w-full max-w-full touch-pan-y overflow-hidden bg-beige outline-none focus-visible:ring-2 focus-visible:ring-gold"
      >
        <div
          className={cn(
            'flex h-full w-full',
            dragOffset === 0 ? 'transition-transform duration-300 ease-out' : '',
          )}
          style={{
            transform: `translateX(calc(-${index * 100}% + ${dragOffset}px))`,
          }}
        >
          {images.map((im, i) => {
            const isActive = i === index;
            return (
              <div
                key={im.id}
                className={cn(
                  'relative h-full w-full min-w-full shrink-0 overflow-hidden',
                  isActive && zoom ? 'cursor-zoom-out' : 'cursor-zoom-in',
                )}
                onClick={() => {
                  if (touchMoved.current) return;
                  if (isActive) setZoom((z) => !z);
                }}
                onMouseLeave={() => isActive && setZoom(false)}
                onMouseEnter={() => {
                  if (isActive && window.matchMedia('(hover: hover)').matches) setZoom(true);
                }}
                onMouseMove={(e) => {
                  if (!isActive) return;
                  const r = e.currentTarget.getBoundingClientRect();
                  setOrigin(`${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`);
                }}
              >
                <img
                  src={cloudinaryUrl(im.url, 1000)}
                  alt={im.alt || `${alt} ${i + 1}`}
                  loading={i === 0 ? 'eager' : 'lazy'}
                  draggable={false}
                  className="h-full w-full object-cover transition-transform duration-200"
                  style={{
                    transform: isActive && zoom ? 'scale(2.1)' : 'scale(1)',
                    transformOrigin: origin,
                  }}
                />
                {!isSizeChartImage(im.alt) && <WatermarkOverlay variant="center" />}
              </div>
            );
          })}
        </div>

        {count > 1 && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                prev();
              }}
              aria-label="Previous image"
              className="absolute left-2 top-1/2 z-20 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-charcoal shadow-md backdrop-blur-sm transition hover:bg-white active:scale-95 sm:left-3 sm:h-10 sm:w-10"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                next();
              }}
              aria-label="Next image"
              className="absolute right-2 top-1/2 z-20 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-charcoal shadow-md backdrop-blur-sm transition hover:bg-white active:scale-95 sm:right-3 sm:h-10 sm:w-10"
            >
              <ChevronRight className="h-5 w-5" />
            </button>

            <span className="pointer-events-none absolute bottom-2.5 right-2.5 z-20 rounded-full bg-charcoal/75 px-2.5 py-0.5 text-[11px] font-medium text-ivory backdrop-blur-sm sm:bottom-3 sm:right-3 sm:py-1 sm:text-xs">
              {index + 1} / {count}
            </span>

            <div className="absolute bottom-2.5 left-1/2 z-20 flex max-w-[60%] -translate-x-1/2 items-center gap-1.5 overflow-hidden rounded-full bg-charcoal/40 px-2.5 py-1.5 backdrop-blur-sm sm:hidden">
              {images.map((im, i) => (
                <button
                  key={im.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onChange(i);
                  }}
                  aria-label={`Go to image ${i + 1}`}
                  className={cn(
                    'h-1.5 shrink-0 rounded-full transition-all',
                    i === index ? 'w-4 bg-white' : 'w-1.5 bg-white/60',
                  )}
                />
              ))}
            </div>
          </>
        )}
      </div>

      {count > 1 && (
        <ul className="mt-3 flex w-full max-w-full gap-2 overflow-x-auto pb-1">
          {images.map((im, i) => (
            <li key={im.id} className="shrink-0">
              <button
                type="button"
                onClick={() => onChange(i)}
                aria-label={`Show image ${i + 1}`}
                aria-current={i === index ? 'true' : undefined}
                className={cn(
                  'block h-16 w-14 overflow-hidden border-2 transition sm:h-20 sm:w-16',
                  i === index ? 'border-gold opacity-100' : 'border-transparent opacity-70 hover:opacity-100',
                )}
              >
                <Img src={im.url} alt="" width={120} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function ProductDetail() {
  const { slug = '' } = useParams();
  const nav = useNavigate();
  const { add } = useCart();
  const { data: settings } = useSettings();
  const sizeChartRef = useRef<HTMLDivElement | null>(null);

  const { data: product, isLoading, isError } = useQuery({
    queryKey: ['product', slug],
    queryFn: () => api<{ product: Product }>(`/products/${slug}`).then((r) => r.product),
  });
  const related = useQuery({ queryKey: ['related', slug], queryFn: () => api<{ items: CardProduct[] }>(`/products/${slug}/related`).then((r) => r.items), enabled: !!product });
  const reviews = useQuery({
    queryKey: ['reviews', slug],
    queryFn: () => api<{ average: number | null; count: number; reviews: { id: string; rating: number; title: string | null; body: string; author: string }[] }>(`/products/${slug}/reviews`),
    enabled: !!product,
  });

  const [colorId, setColorId] = useState<string | null>(null);
  const [size, setSize] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [imgIdx, setImgIdx] = useState(0);
  const [added, setAdded] = useState(false);
  const [tab, setTab] = useState<'description' | 'specs' | 'delivery'>('description');
  const [viewed, setViewed] = useState(() => readViewed());
  const [lightbox, setLightbox] = useState<{ src: string; alt: string } | null>(null);

  useEffect(() => {
    if (!product) return;
    setSize(null); setQty(1); setImgIdx(0); setAdded(false);
    const firstAvail = product.variants.find((v) => v.available)?.color?.id ?? product.colors[0]?.id ?? null;
    setColorId(firstAvail);
    const thumb = product.images.find((i) => !isSizeChartImage(i.alt))?.url ?? product.images[0]?.url ?? null;
    rememberViewed({ slug: product.slug, name: product.name, image: thumb });
    setViewed(readViewed().filter((v) => v.slug !== product.slug));
  }, [product]);

  const hasSizes = !!product?.variants.some((v) => v.sizeLabel);
  const hasColors = (product?.colors.length ?? 0) > 0;

  const sizes = useMemo(() => {
    if (!product) return [];
    const order: string[] = [];
    for (const v of product.variants) if (v.sizeLabel && !order.includes(v.sizeLabel)) order.push(v.sizeLabel);
    return order.map((label) => ({ label, variant: product.variants.find((v) => v.sizeLabel === label && (!hasColors || v.color?.id === colorId)) }));
  }, [product, colorId, hasColors]);

  const variant = useMemo(() => {
    if (!product) return undefined;
    return product.variants.find((v) => (!hasSizes || v.sizeLabel === size) && (!hasColors || v.color?.id === colorId));
  }, [product, size, colorId, hasSizes, hasColors]);

  const { images, sizeCharts } = useMemo(() => {
    if (!product) return { images: [], sizeCharts: [] };
    const charts = product.images.filter((i) => isSizeChartImage(i.alt));
    const regular = product.images.filter((i) => !isSizeChartImage(i.alt));
    const pool = regular.length ? regular : product.images;
    const forColor = pool.filter((i) => i.colorId === colorId);
    const ordered = forColor.length ? [...forColor, ...pool.filter((i) => i.colorId !== colorId)] : pool;
    return { images: ordered, sizeCharts: charts };
  }, [product, colorId]);

  useEffect(() => setImgIdx(0), [colorId]);

  const needsSize = hasSizes && !size;
  const price = variant?.price ?? product?.currentPrice ?? '0';
  const maxQty = product?.isPreOrder ? 20 : Math.max(1, Math.min(variant?.stock ?? 1, 20));

  useSeo({
    title: product ? product.seoTitle || `${product.name} | ${settings?.storeName ?? 'Lavish Things'}` : 'Product',
    description: product ? product.seoDescription || product.shortDescription || product.description.slice(0, 155) : undefined,
    image: images[0]?.url ?? product?.images[0]?.url,
    type: 'product',
    path: `/product/${slug}`,
    jsonLd: product && {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: product.name,
      sku: product.sku,
      description: product.shortDescription || product.description.slice(0, 300),
      image: product.images.map((i) => i.url),
      brand: product.brand ? { '@type': 'Brand', name: product.brand.name } : undefined,
      aggregateRating: reviews.data?.count ? { '@type': 'AggregateRating', ratingValue: reviews.data.average, reviewCount: reviews.data.count } : undefined,
      offers: { '@type': 'Offer', priceCurrency: 'BDT', price: product.currentPrice, availability: product.inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock' },
    },
  });

  if (isLoading) return <div className="container-x grid gap-8 overflow-x-hidden py-8 md:grid-cols-2 md:gap-10"><Skeleton className="aspect-[3/4] w-full" /><div className="min-w-0 space-y-4"><Skeleton className="h-10 w-2/3" /><Skeleton className="h-6 w-1/4" /><Skeleton className="h-40" /></div></div>;
  if (isError || !product) return <div className="container-x py-24 text-center"><h1 className="text-3xl">Product not found</h1><Link to="/products" className="mt-4 inline-block underline">Browse all products</Link></div>;

  const addToCart = (go: 'stay' | 'buy') => {
    if (!variant || !variant.available) return;
    if (go === 'buy') return nav(`/checkout?buy=${variant.id}&qty=${qty}`);
    add(variant.id, qty);
    setAdded(true);
    setTimeout(() => setAdded(false), 2500);
  };

  const openSizeGuide = () => {
    setTab('description');
    setTimeout(() => sizeChartRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
  };

  const stockText = !variant
    ? (needsSize ? 'Select a size' : 'Unavailable')
    : product.isPreOrder
      ? 'Pre-order (50% advance on product price)'
      : variant.stock === 0
        ? 'Out of stock'
        : variant.stock <= 5
          ? `Only ${variant.stock} left`
          : 'In stock';

  return (
    <div className="container-x overflow-x-hidden py-6 sm:py-8">
      <nav className="mb-4 truncate text-xs text-charcoal/60 sm:mb-6" aria-label="Breadcrumb">
        <Link to="/" className="hover:underline">Home</Link> / {product.category.parent && <><Link to={`/category/${product.category.parent.slug}`} className="hover:underline">{product.category.parent.name}</Link> / </>}
        <Link to={`/category/${product.category.slug}`} className="hover:underline">{product.category.name}</Link>
      </nav>

      <div className="grid min-w-0 gap-6 md:grid-cols-2 md:gap-10">
        <ProductGallery images={images} alt={product.name} index={imgIdx} onChange={setImgIdx} />

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {product.brand && <p className="text-xs uppercase tracking-widest text-charcoal/50">{product.brand.name}</p>}
            {product.isPreOrder && <Badge className="bg-charcoal text-gold">Pre-Order</Badge>}
          </div>
          <h1 className="mt-1 break-words text-2xl font-semibold leading-tight sm:text-3xl md:text-4xl">{product.name}</h1>
          <p className="mt-1 text-xs text-charcoal/50">SKU: {variant?.sku ?? product.sku}</p>
          {reviews.data && reviews.data.count > 0 && <p className="mt-2 flex items-center gap-1 text-sm"><Star className="h-4 w-4 fill-gold text-gold" /> {reviews.data.average} <span className="text-charcoal/50">({reviews.data.count})</span></p>}

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <PriceTag price={price} regularPrice={undefined} large />
            {product.discountPercent > 0 && <><span className="text-charcoal/50 line-through">{formatBDT(product.regularPrice)}</span><Badge className="bg-gold text-charcoal">Save {product.discountPercent}%</Badge></>}
          </div>
          {product.isPreOrder && (
            <p className="mt-3 border border-gold/50 bg-beige/60 px-3 py-2 text-xs leading-relaxed text-charcoal">
              Pre-order item: 50% advance payment on the product price is required at checkout; the remaining 50% plus delivery charge is payable as Cash on Delivery.
            </p>
          )}
          {product.shortDescription && <p className="mt-4 break-words text-sm text-charcoal/80">{product.shortDescription}</p>}

          {hasColors && (
            <div className="mt-6">
              <p className="mb-2 text-xs uppercase tracking-widest">Color: <span className="font-semibold">{product.colors.find((c) => c.id === colorId)?.name}</span></p>
              <div className="flex flex-wrap gap-2">
                {product.colors.map((c) => {
                  const anyAvail = product.variants.some((v) => v.color?.id === c.id && v.available);
                  return (
                    <button key={c.id} onClick={() => { setColorId(c.id); setSize(null); setQty(1); }} aria-label={c.name} aria-pressed={c.id === colorId} title={c.name + (anyAvail ? '' : ' (sold out)')}
                      className={cn('h-9 w-9 rounded-full border-2 p-0.5', c.id === colorId ? 'border-gold' : 'border-charcoal/20', !anyAvail && 'opacity-40')}>
                      <span className="block h-full w-full rounded-full border border-charcoal/10" style={{ background: c.hex }} />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {hasSizes && (
            <div className="mt-6">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-xs uppercase tracking-widest">Size{size && <>: <span className="font-semibold">{size}</span></>}</p>
                {sizeCharts.length > 0 && (
                  <button type="button" onClick={openSizeGuide} className="text-xs font-medium text-gold-dark underline underline-offset-2 hover:text-charcoal">
                    Size guide
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Size">
                {sizes.map(({ label, variant: v }) => {
                  const ok = !!v?.available;
                  return (
                    <button key={label} role="radio" aria-checked={label === size} disabled={!ok} onClick={() => { setSize(label); setQty(1); }}
                      className={cn('min-w-12 border px-3 py-2 text-sm', label === size ? 'border-charcoal bg-charcoal text-ivory' : 'border-charcoal/30 hover:border-charcoal', !ok && 'cursor-not-allowed border-charcoal/10 text-charcoal/30 line-through hover:border-charcoal/10')}>
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <p className={cn('mt-4 text-sm', product.isPreOrder ? 'font-medium text-gold-dark' : variant?.stock === 0 || !variant ? 'text-charcoal/60' : variant.stock <= 5 ? 'text-orange-700' : 'text-green-700')} aria-live="polite">{stockText}</p>

          <div className="mt-4 flex items-center gap-4">
            <div className="flex items-center border border-charcoal/30">
              <button className="p-3" aria-label="Decrease quantity" onClick={() => setQty((q) => Math.max(1, q - 1))}><Minus className="h-4 w-4" /></button>
              <span className="w-10 text-center text-sm" aria-live="polite">{qty}</span>
              <button className="p-3" aria-label="Increase quantity" onClick={() => setQty((q) => Math.min(maxQty, q + 1))}><Plus className="h-4 w-4" /></button>
            </div>
          </div>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Button size="lg" className="w-full sm:flex-1" disabled={!variant?.available} onClick={() => addToCart('stay')}>{added ? <><Check className="h-4 w-4" /> Added to cart</> : needsSize ? 'Select a size' : product.isPreOrder ? 'Pre-order now' : 'Add to cart'}</Button>
            <Button size="lg" variant="gold" className="w-full sm:flex-1" disabled={!variant?.available} onClick={() => addToCart('buy')}>Buy now</Button>
          </div>
          {added && <p className="mt-3 text-sm"><Link to="/cart" className="underline">View cart</Link></p>}

          <div className="mt-8 border-t border-charcoal/10 pt-4">
            <div className="flex gap-5 overflow-x-auto text-sm sm:gap-6" role="tablist">
              {(['description', 'specs', 'delivery'] as const).map((t) => (
                <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={cn('shrink-0 border-b-2 pb-2 capitalize', tab === t ? 'border-gold' : 'border-transparent text-charcoal/60')}>{t === 'specs' ? 'Specifications' : t === 'delivery' ? 'Delivery' : 'Description'}</button>
              ))}
            </div>
            <div className="mt-4 break-words text-sm leading-relaxed text-charcoal/80" role="tabpanel">
              {tab === 'description' && (
                <div className="space-y-5">
                  <p className="whitespace-pre-line">{product.description || product.shortDescription || (sizeCharts.length ? '' : 'No description yet.')}</p>
                  {sizeCharts.length > 0 && (
                    <div ref={sizeChartRef} className="space-y-3 border-t border-charcoal/10 pt-4">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold uppercase tracking-widest text-charcoal">Size Details</p>
                        <span className="text-xs text-charcoal/50">Tap image to view full size</span>
                      </div>
                      {sizeCharts.map((im) => (
                        <div key={im.id} className="space-y-2 border border-charcoal/15 bg-white p-2">
                          <button
                            type="button"
                            onClick={() => setLightbox({ src: im.url, alt: im.alt || 'Size Details' })}
                            className="group relative block w-full overflow-hidden text-left"
                            aria-label={`Open full-size ${im.alt || 'Size Details'}`}
                          >
                            <img src={im.url} alt={im.alt || 'Size Details'} className="h-auto w-full object-contain" />
                            <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded bg-charcoal/75 px-2 py-1 text-[11px] font-medium text-ivory opacity-90 backdrop-blur-sm transition group-hover:opacity-100">
                              <Maximize2 className="h-3 w-3" /> Full view
                            </span>
                          </button>
                          <div className="flex items-center justify-end px-1">
                            <a
                              href={im.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              download
                              className="inline-flex items-center gap-1.5 text-xs font-medium text-charcoal/70 underline underline-offset-2 hover:text-charcoal"
                            >
                              <Download className="h-3.5 w-3.5" /> Save original image
                            </a>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {tab === 'specs' && (
                <dl className="grid grid-cols-[100px_1fr] gap-y-2 sm:grid-cols-[120px_1fr]">
                  <dt className="text-charcoal/50">SKU</dt><dd>{product.sku}</dd>
                  {product.brand && <><dt className="text-charcoal/50">Brand</dt><dd>{product.brand.name}</dd></>}
                  <dt className="text-charcoal/50">Category</dt><dd>{product.category.name}</dd>
                  {hasSizes && <><dt className="text-charcoal/50">Sizes</dt><dd>{[...new Set(product.variants.map((v) => v.sizeLabel))].join(', ')}</dd></>}
                  {hasColors && <><dt className="text-charcoal/50">Colors</dt><dd>{product.colors.map((c) => c.name).join(', ')}</dd></>}
                  {product.weightGrams && <><dt className="text-charcoal/50">Weight</dt><dd>{product.weightGrams} g</dd></>}
                  {product.tags.length > 0 && <><dt className="text-charcoal/50">Tags</dt><dd>{product.tags.join(', ')}</dd></>}
                </dl>
              )}
              {tab === 'delivery' && (
                <div className="space-y-2">
                  <p className="flex items-center gap-2"><Truck className="h-4 w-4 shrink-0" /> Delivery across Bangladesh from Chittagong.</p>
                  {settings && <p>Inside Chittagong {formatBDT(settings.deliveryChargeDhaka)} · Outside Chittagong {formatBDT(settings.deliveryChargeOutside)}{Number(settings.freeDeliveryThreshold) > 0 && <> · Free on orders over {formatBDT(settings.freeDeliveryThreshold)}</>}</p>}
                  <p>{product.isPreOrder ? 'Pre-order items require 50% advance payment on the product price; remaining 50% plus delivery charge is Cash on Delivery.' : 'In-stock items can be paid via Cash on Delivery or online payment.'}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {reviews.data && reviews.data.reviews.length > 0 && (
        <section className="mt-14 sm:mt-16">
          <h2 className="mb-6 text-2xl sm:text-3xl">Customer reviews</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {reviews.data.reviews.map((r) => (
              <div key={r.id} className="bg-white p-5">
                <p className="flex gap-0.5 text-gold">{Array.from({ length: r.rating }).map((_, i) => <Star key={i} className="h-4 w-4 fill-current" />)}</p>
                {r.title && <p className="mt-2 font-medium">{r.title}</p>}
                <p className="mt-1 break-words text-sm">{r.body}</p>
                <p className="mt-2 text-xs text-charcoal/50">{r.author}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {(related.data?.length ?? 0) > 0 && (
        <section className="mt-14 sm:mt-16">
          <h2 className="mb-6 text-2xl sm:text-3xl">You may also like</h2>
          <ProductGrid items={related.data!.slice(0, 4)} />
          {related.data!.length > 4 && <><h3 className="mb-4 mt-10 text-xl sm:mt-12 sm:text-2xl">Similar products</h3><ProductGrid items={related.data!.slice(4, 8)} /></>}
        </section>
      )}

      {viewed.length > 0 && (
        <section className="mt-14 sm:mt-16">
          <h2 className="mb-4 text-xl sm:text-2xl">Recently viewed</h2>
          <ul className="flex w-full max-w-full gap-4 overflow-x-auto pb-2">
            {viewed.slice(0, 8).map((v) => (
              <li key={v.slug} className="w-32 shrink-0">
                <Link to={`/product/${v.slug}`}><div className="aspect-[3/4] overflow-hidden bg-beige"><Img src={v.image} alt={v.name} width={200} /></div><p className="mt-1 line-clamp-2 text-xs">{v.name}</p></Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {lightbox && <OriginalLightbox src={lightbox.src} alt={lightbox.alt} onClose={() => setLightbox(null)} />}
    </div>
  );
}
