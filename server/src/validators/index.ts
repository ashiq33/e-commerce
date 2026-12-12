import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { normalizeBdPhone } from '../utils/phone';

export const DIVISIONS = ['Barishal', 'Chattogram', 'Dhaka', 'Khulna', 'Mymensingh', 'Rajshahi', 'Rangpur', 'Sylhet'] as const;

const bool = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1')
  .optional();

/** Money amount: accepts "850", "850.50" or 850.5; max 2 decimals, 0 - 10,000,000. Returns a Decimal. */
export const amount = z.union([z.string(), z.number()]).transform((v, ctx) => {
  try {
    const d = new Prisma.Decimal(v);
    if (!d.isFinite() || d.isNegative() || d.decimalPlaces() > 2 || d.gt(10_000_000)) throw new Error('bad');
    return d;
  } catch {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Enter a valid amount (max 2 decimals)' });
    return z.NEVER;
  }
});

export const phoneSchema = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const p = normalizeBdPhone(v);
    if (!p) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Enter a valid Bangladeshi mobile number (e.g. 01712345678)' });
      return z.NEVER;
    }
    return p;
  });

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128)
  .regex(/[A-Za-z]/, 'Password needs at least one letter')
  .regex(/\d/, 'Password needs at least one number');

const emailSchema = z.string().trim().toLowerCase().email().max(200);
const optionalText = (max: number) =>
  z.string().trim().max(max).nullish().transform((v) => (v ? v : null));

// ---------- Auth ----------
export const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  phone: phoneSchema,
  email: emailSchema.optional().or(z.literal('').transform(() => undefined)),
  password: passwordSchema,
});
export const loginSchema = z.object({
  identifier: z.string().trim().min(3).max(200),
  password: z.string().min(1).max(128),
});
export const profileSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  email: emailSchema.nullish(),
});
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1), newPassword: passwordSchema });
export const staffCreateSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: emailSchema,
  password: passwordSchema,
  role: z.enum(['SUPER_ADMIN', 'ADMIN', 'ORDER_MANAGER', 'INVENTORY_MANAGER']),
});
export const staffUpdateSchema = z.object({
  role: z.enum(['SUPER_ADMIN', 'ADMIN', 'ORDER_MANAGER', 'INVENTORY_MANAGER']).optional(),
  isActive: z.boolean().optional(),
  password: passwordSchema.optional(),
});

// ---------- Catalog ----------
const variantInput = z.object({
  id: z.string().optional(),
  sizeLabel: z.string().trim().min(1).max(30).nullish().transform((v) => v ?? null),
  colorId: z.string().nullish().transform((v) => v ?? null),
  price: amount.nullish().transform((v) => v ?? null),
  stock: z.number().int().min(0).max(1_000_000).default(0),
  isActive: z.boolean().default(true),
});

const imageInput = z.object({
  id: z.string().optional(),
  url: z.string().url(),
  publicId: z.string().min(1),
  alt: z.string().max(200).nullish(),
  colorId: z.string().nullish().transform((v) => v ?? null),
});

export const productInputSchema = z
  .object({
    name: z.string().trim().min(2).max(200),
    slug: z.string().trim().max(120).optional(),
    sku: z.string().trim().min(2).max(40).optional(),
    categoryId: z.string().min(1),
    brandId: z.string().nullish().transform((v) => v ?? null),
    description: z.string().max(10000).default(''),
    shortDescription: z.string().max(500).default(''),
    regularPrice: amount,
    salePrice: amount.nullish().transform((v) => v ?? null),
    status: z.enum(['DRAFT', 'ACTIVE', 'ARCHIVED']).default('DRAFT'),
    isFeatured: z.boolean().default(false),
    isNewArrival: z.boolean().default(false),
    isPreOrder: z.boolean().default(false),
    weightGrams: z.number().int().min(0).max(1_000_000).nullish().transform((v) => v ?? null),
    tags: z.array(z.string().trim().min(1).max(40)).max(30).default([]),
    seoTitle: optionalText(160),
    seoDescription: optionalText(320),
    variants: z.array(variantInput).min(1).max(200),
    images: z.array(imageInput).max(20).default([]),
  })
  .refine((p) => !p.salePrice || p.salePrice.lt(p.regularPrice), {
    path: ['salePrice'],
    message: 'Discounted price must be lower than the regular price',
  })
  .refine(
    (p) => {
      const keys = p.variants.map((v) => `${(v.sizeLabel ?? '').toLowerCase()}|${v.colorId ?? ''}`);
      return new Set(keys).size === keys.length;
    },
    { path: ['variants'], message: 'Two variants have the same size and color' },
  );

export type ProductInput = z.infer<typeof productInputSchema>;

export const categoryInputSchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: z.string().trim().max(120).optional(),
  description: optionalText(500),
  parentId: z.string().nullish().transform((v) => v ?? null),
  imageUrl: z.string().url().nullish().transform((v) => v ?? null),
  imagePublicId: z.string().nullish().transform((v) => v ?? null),
  isActive: z.boolean().default(true),
  showInNav: z.boolean().default(true),
});
export const brandInputSchema = z.object({ name: z.string().trim().min(1).max(100) });
export const colorInputSchema = z.object({
  name: z.string().trim().min(1).max(40),
  hex: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex color like #111111'),
});
export const sizeSystemInputSchema = z.object({
  name: z.string().trim().min(1).max(60),
  description: optionalText(200),
  options: z.array(z.string().trim().min(1).max(30)).max(60).refine((a) => new Set(a.map((s) => s.toLowerCase())).size === a.length, 'Duplicate size values'),
});
export const reorderSchema = z.object({ ids: z.array(z.string()).min(1) });

export const productListQuery = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.string().max(100).optional(),
  brand: z.string().max(100).optional(),
  size: z.string().max(30).optional(),
  color: z.string().max(40).optional(),
  minPrice: z.coerce.number().min(0).optional(),
  maxPrice: z.coerce.number().min(0).optional(),
  featured: bool,
  isNew: bool,
  onSale: bool,
  inStock: bool,
  sort: z.enum(['relevance', 'newest', 'price_asc', 'price_desc']).default('newest'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(48).default(12),
});
export type ProductListQuery = z.infer<typeof productListQuery>;

export const adminProductQuery = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(['DRAFT', 'ACTIVE', 'ARCHIVED']).optional(),
  categoryId: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const searchQuery = z.object({ q: z.string().trim().min(1).max(100) });

// ---------- Inventory ----------
export const stockAdjustSchema = z.object({
  variantId: z.string().min(1),
  mode: z.enum(['set', 'add', 'remove']),
  quantity: z.number().int().min(0).max(1_000_000),
  reason: z.string().trim().min(3, 'Please give a reason').max(200),
});
export const inventoryQuery = z.object({
  q: z.string().trim().max(100).optional(),
  filter: z.enum(['all', 'low', 'out']).default('all'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
export const txQuery = z.object({
  variantId: z.string().optional(),
  productId: z.string().optional(),
  type: z.enum(['INITIAL', 'STOCK_IN', 'STOCK_OUT', 'ADJUSTMENT', 'ORDER_DEDUCT', 'ORDER_RESTORE']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

// ---------- Cart & orders ----------
const cartItem = z.object({ variantId: z.string().min(1), quantity: z.number().int().min(1).max(20) });
export const cartValidateSchema = z.object({
  items: z.array(cartItem).max(50),
  district: z.string().trim().max(80).optional(),
  couponCode: z.string().trim().max(40).optional(),
});
export const cartSyncSchema = z.object({ items: z.array(cartItem).max(50) });

export const orderInputSchema = z.object({
  items: z.array(cartItem).min(1).max(50),
  customer: z.object({
    fullName: z.string().trim().min(2).max(100),
    phone: phoneSchema,
    email: emailSchema.optional().or(z.literal('').transform(() => undefined)),
    division: z.enum(DIVISIONS),
    district: z.string().trim().min(2).max(80),
    upazila: z.string().trim().min(2).max(80),
    address: z.string().trim().min(5).max(300),
    instructions: z.string().trim().max(300).optional(),
  }),
  paymentMethod: z.enum(['COD', 'BKASH', 'NAGAD', 'ROCKET', 'CARD', 'BANK_TRANSFER', 'ONLINE']).default('COD'),
  couponCode: z.string().trim().max(40).optional(),
  bkashTrxId: z.string().trim().min(4).max(60).optional(),
  paymentRef: z.string().trim().min(2).max(120).optional(),
});
  paymentMethod: z.enum(['COD', 'BKASH', 'NAGAD', 'ONLINE']).default('COD'),
  couponCode: z.string().trim().max(40).optional(),
  bkashTrxId: z.string().trim().min(4).max(60).optional(),
});
export type OrderInput = z.infer<typeof orderInputSchema>;

export const trackSchema = z.object({ orderNumber: z.string().trim().min(5).max(40), phone: phoneSchema });

export const orderStatusSchema = z.object({
  status: z.enum(['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED']),
  note: z.string().trim().max(300).optional(),
});
export const paymentStatusSchema = z.object({
  paymentStatus: z.enum(['UNPAID', 'PAID', 'FAILED', 'REFUNDED']),
  providerRef: z.string().trim().max(100).optional(),
});
export const orderNotesSchema = z.object({ internalNotes: z.string().trim().max(2000) });
export const orderNoteSchema = orderNotesSchema;
export const adminOrderQuery = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED']).optional(),
  paymentMethod: z.enum(['COD', 'BKASH', 'NAGAD', 'ONLINE']).optional(),
  paymentStatus: z.enum(['UNPAID', 'PAID', 'FAILED', 'REFUNDED']).optional(),
  customerId: z.string().optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const addressSchema = z.object({
  label: optionalText(40),
  fullName: z.string().trim().min(2).max(100),
  phone: phoneSchema,
  division: z.enum(DIVISIONS),
  district: z.string().trim().min(2).max(80),
  upazila: z.string().trim().min(2).max(80),
  address: z.string().trim().min(5).max(300),
  isDefault: z.boolean().default(false),
});

export const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  title: optionalText(120),
  body: z.string().trim().min(3).max(2000),
});

// ---------- Store ----------
export const couponSchema = z.object({
  code: z.string().trim().min(3).max(40).transform((v) => v.toUpperCase().replace(/\s+/g, '')),
  type: z.enum(['PERCENT', 'FIXED']),
  value: amount,
  minOrder: amount.nullish().transform((v) => v ?? null),
  maxUses: z.number().int().min(1).nullish().transform((v) => v ?? null),
  startsAt: z.coerce.date().nullish().transform((v) => v ?? null),
  expiresAt: z.coerce.date().nullish().transform((v) => v ?? null),
  isActive: z.boolean().default(true),
}).refine((c) => c.type !== 'PERCENT' || c.value.lte(100), { path: ['value'], message: 'Percent cannot exceed 100' });

export const bannerSchema = z.object({
  title: z.string().trim().min(1).max(150),
  subtitle: optionalText(250),
  imageUrl: z.string().url().nullish().transform((v) => v ?? null),
  imagePublicId: z.string().nullish().transform((v) => v ?? null),
  linkUrl: optionalText(300),
  buttonLabel: optionalText(40),
  placement: z.enum(['HERO', 'PROMO']).default('HERO'),
  sortOrder: z.number().int().default(0),
  isActive: z.boolean().default(true),
});

export const navLinkSchema = z.object({
  label: z.string().trim().min(1).max(40),
  href: z.string().trim().min(1).max(200),
  sortOrder: z.number().int().default(0),
  isActive: z.boolean().default(true),
});

export const settingsSchema = z
  .object({
    storeName: z.string().trim().min(1).max(80),
    tagline: optionalText(160),
    logoUrl: z.string().url().nullish(),
    logoPublicId: z.string().nullish(),
    faviconUrl: z.string().url().nullish(),
    email: z.string().email().nullish().or(z.literal('')),
    phone: optionalText(40),
    whatsapp: optionalText(40),
    address: optionalText(300),
    bkashNumber: optionalText(40),
    nagadNumber: optionalText(40),
    rocketNumber: optionalText(40),
    bankDetails: optionalText(500),
    cardPaymentEnabled: z.boolean(),
    cardInstructions: optionalText(500),
    facebookUrl: z.string().url().nullish().or(z.literal('')),
    instagramUrl: z.string().url().nullish().or(z.literal('')),
    youtubeUrl: z.string().url().nullish().or(z.literal('')),
    tiktokUrl: z.string().url().nullish().or(z.literal('')),
    announcementText: optionalText(200),
    announcementActive: z.boolean(),
    deliveryChargeDhaka: amount,
    deliveryChargeOutside: amount,
    freeDeliveryThreshold: amount,
    lowStockThreshold: z.number().int().min(0).max(10000),
    seoTitle: optionalText(160),
    seoDescription: optionalText(320),
    ogImageUrl: z.string().url().nullish().or(z.literal('')),
    gaMeasurementId: z.string().trim().regex(/^G-[A-Z0-9]+$/i).nullish().or(z.literal('')),
    fbPixelId: z.string().trim().regex(/^\d{5,20}$/).nullish().or(z.literal('')),
  })
  .partial();

export const newsletterSchema = z.object({ email: emailSchema });
export const pageQuery = z.object({
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
