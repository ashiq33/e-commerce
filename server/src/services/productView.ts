import { Prisma } from '@prisma/client';

const isSizeChart = (alt?: string | null) => /\bsize\b/i.test(alt ?? '');

export const cardInclude = {
  brand: { select: { name: true, slug: true } },
  category: { select: { name: true, slug: true } },
  images: { orderBy: { sortOrder: 'asc' as const }, select: { url: true, alt: true } },
  variants: {
    where: { isActive: true },
    orderBy: { sortOrder: 'asc' as const },
    select: {
      sizeLabel: true,
      price: true,
      inventory: { select: { quantity: true } },
    },
  },
} satisfies Prisma.ProductInclude;

export const detailInclude = {
  brand: true,
  category: { include: { parent: true } },
  images: { orderBy: { sortOrder: 'asc' as const } },
  variants: { orderBy: { sortOrder: 'asc' as const }, include: { color: true, inventory: true } },
} satisfies Prisma.ProductInclude;

type CardProduct = Prisma.ProductGetPayload<{ include: typeof cardInclude }>;
type DetailProduct = Prisma.ProductGetPayload<{ include: typeof detailInclude }>;

const qty = (v: { inventory: { quantity: number } | null }) => v.inventory?.quantity ?? 0;

function discountPercent(regular: Prisma.Decimal, current: Prisma.Decimal) {
  if (regular.lte(0) || current.gte(regular)) return 0;
  return Math.round(regular.minus(current).dividedBy(regular).times(100).toNumber());
}

/** Compact product used in grids, search suggestions and carousels. Money values are strings. */
export function toCard(p: CardProduct) {
  const sizes = new Map<string, boolean>();
  for (const v of p.variants) if (v.sizeLabel) sizes.set(v.sizeLabel, (sizes.get(v.sizeLabel) ?? false) || qty(v) > 0);
  const prices = p.variants.map((v) => v.price ?? p.currentPrice);
  const price = prices.length ? Prisma.Decimal.min(...prices) : p.currentPrice;
  const photos = p.images.filter((i) => !isSizeChart(i.alt));
  const mainPhotos = photos.length ? photos : p.images;
  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    sku: p.sku,
    brand: p.brand?.name ?? null,
    category: p.category ? { name: p.category.name, slug: p.category.slug } : null,
    price,
    regularPrice: p.regularPrice,
    onSale: p.salePrice !== null,
    discountPercent: discountPercent(p.regularPrice, price),
    image: mainPhotos[0]?.url ?? null,
    secondImage: mainPhotos[1]?.url ?? null,
    isNew: p.isNewArrival,
    isFeatured: p.isFeatured,
    isPreOrder: p.isPreOrder,
    inStock: p.isPreOrder || p.variants.some((v) => qty(v) > 0),
    sizes: [...sizes.entries()].map(([label, inStock]) => ({ label, inStock: p.isPreOrder || inStock })),
  };
}

export function toDetail(p: DetailProduct, opts: { includeInactive: boolean }) {
  const variants = p.variants.filter((v) => opts.includeInactive || v.isActive);
  const colors = new Map<string, { id: string; name: string; hex: string }>();
  for (const v of variants) if (v.color) colors.set(v.color.id, { id: v.color.id, name: v.color.name, hex: v.color.hex });
  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    sku: p.sku,
    description: p.description,
    shortDescription: p.shortDescription,
    status: p.status,
    isFeatured: p.isFeatured,
    isNewArrival: p.isNewArrival,
    isPreOrder: p.isPreOrder,
    weightGrams: p.weightGrams,
    tags: p.tags,
    seoTitle: p.seoTitle,
    seoDescription: p.seoDescription,
    regularPrice: p.regularPrice,
    salePrice: p.salePrice,
    currentPrice: p.currentPrice,
    discountPercent: discountPercent(p.regularPrice, p.currentPrice),
    brand: p.brand ? { id: p.brand.id, name: p.brand.name, slug: p.brand.slug } : null,
    category: { id: p.category.id, name: p.category.name, slug: p.category.slug, parent: p.category.parent ? { name: p.category.parent.name, slug: p.category.parent.slug } : null },
    images: p.images.map((i) => ({ id: i.id, url: i.url, publicId: i.publicId, alt: i.alt, colorId: i.colorId })),
    colors: [...colors.values()],
    variants: variants.map((v) => {
      const stock = qty(v);
      return {
        id: v.id,
        sku: v.sku,
        sizeLabel: v.sizeLabel,
        color: v.color ? { id: v.color.id, name: v.color.name, hex: v.color.hex } : null,
        price: v.price ?? p.currentPrice,
        priceOverride: v.price,
        stock,
        isActive: v.isActive,
        available: v.isActive && (p.isPreOrder || stock > 0),
      };
    }),
    inStock: variants.some((v) => v.isActive && (p.isPreOrder || qty(v) > 0)),
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}
