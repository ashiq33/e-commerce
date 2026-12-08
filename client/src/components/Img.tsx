import { cloudinarySrcSet, cloudinaryUrl } from '@/lib/cloudinary';
import { cn } from '@/lib/utils';

interface Props {
  src: string | null | undefined;
  alt: string;
  width?: number;
  sizes?: string;
  className?: string;
  eager?: boolean;
}

/** Responsive, lazy-loaded image. Shows an elegant placeholder when a product has no photo yet. */
export function Img({ src, alt, width = 600, sizes, className, eager }: Props) {
  if (!src) {
    return (
      <div className={cn('flex h-full w-full items-center justify-center bg-gradient-to-br from-beige to-ivory', className)} role="img" aria-label={alt}>
        <span className="font-display text-2xl tracking-brand text-gold/70">LT</span>
      </div>
    );
  }
  return (
    <img
      src={cloudinaryUrl(src, width)}
      srcSet={cloudinarySrcSet(src, width)}
      sizes={sizes}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={eager ? 'high' : undefined}
      decoding="async"
      className={cn('h-full w-full object-cover', className)}
    />
  );
}
