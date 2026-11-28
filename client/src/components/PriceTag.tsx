import { formatBDT } from '@/lib/format';
import { cn } from '@/lib/utils';

export function PriceTag({ price, regularPrice, className, large }: { price: string; regularPrice?: string; className?: string; large?: boolean }) {
  const onSale = regularPrice !== undefined && Number(regularPrice) > Number(price); // comparison only, no money maths
  return (
    <span className={cn('inline-flex items-baseline gap-2', className)}>
      <span className={cn('font-medium', large && 'text-2xl')}>{formatBDT(price)}</span>
      {onSale && <span className={cn('text-charcoal/50 line-through', large ? 'text-base' : 'text-xs')}>{formatBDT(regularPrice)}</span>}
    </span>
  );
}
