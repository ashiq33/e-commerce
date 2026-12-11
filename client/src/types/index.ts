export interface CardProduct {
  id: string;
  name: string;
  slug: string;
  sku: string;
  brand: string | null;
  category: { name: string; slug: string } | null;
  price: string;
  regularPrice: string;
  onSale: boolean;
  discountPercent: number;
  image: string | null;
  secondImage: string | null;
  isNew: boolean;
  isFeatured: boolean;
  isPreOrder: boolean;
  inStock: boolean;
  sizes: { label: string; inStock: boolean }[];
  relevance?: number;
}

export interface Variant {
  id: string;
  sku: string;
  sizeLabel: string | null;
  color: { id: string; name: string; hex: string } | null;
  price: string;
  stock: number;
  isActive: boolean;
  available: boolean;
}

export interface ProductDetail {
  id: string;
  name: string;
  slug: string;
  sku: string;
  description: string;
  shortDescription: string;
  regularPrice: string;
  salePrice: string | null;
  currentPrice: string;
  discountPercent: number;
  isPreOrder: boolean;
  brand: { id: string; name: string; slug: string } | null;
  category: { id: string; name: string; slug: string; parent: { name: string; slug: string } | null };
  images: { id: string; url: string; alt: string | null; colorId: string | null }[];
  colors: { id: string; name: string; hex: string }[];
  variants: Variant[];
  inStock: boolean;
  tags: string[];
  weightGrams: number | null;
  seoTitle: string | null;
  seoDescription: string | null;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pages: number;
  limit?: number;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  imageUrl: string | null;
  children?: { id: string; name: string; slug: string }[];
}

export interface Banner {
  id: string;
  title: string;
  subtitle: string | null;
  imageUrl: string | null;
  linkUrl: string | null;
  buttonLabel: string | null;
  placement: 'HERO' | 'PROMO';
}

export interface Settings {
  storeName: string;
  tagline: string | null;
  logoUrl: string | null;
  faviconUrl: string | null;
  email: string | null;
  phone: string | null;
  whatsapp: string | null;
  address: string | null;
  bkashNumber: string | null;
  facebookUrl: string | null;
  instagramUrl: string | null;
  youtubeUrl: string | null;
  tiktokUrl: string | null;
  announcementText: string | null;
  announcementActive: boolean;
  deliveryChargeDhaka: string;
  deliveryChargeOutside: string;
  freeDeliveryThreshold: string;
  currencySymbol: string;
  seoTitle: string | null;
  seoDescription: string | null;
  ogImageUrl: string | null;
  gaMeasurementId: string | null;
  fbPixelId: string | null;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  role: string;
  permissions: string[];
}

export interface CartLine {
  variantId: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
  stock: number;
  isPreOrder: boolean;
  issue: string | null;
  productId: string | null;
  name: string | null;
  slug: string | null;
  image: string | null;
  sizeLabel: string | null;
  colorName: string | null;
}

export interface CartPreview {
  ok: boolean;
  hasPreOrder: boolean;
  advanceAmount: string;
  dueAmount: string;
  lines: CartLine[];
  couponError: string | null;
  couponCode: string | null;
  subtotal: string;
  discount: string;
  deliveryCharge: string;
  total: string;
  freeDeliveryThreshold: string;
}

export interface TrackedOrder {
  orderNumber: string;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  isPreOrder?: boolean;
  advanceAmount?: string;
  dueAmount?: string;
  createdAt: string;
  customerName: string;
  division: string;
  district: string;
  upazila: string;
  subtotal: string;
  discount: string;
  deliveryCharge: string;
  total: string;
  items: { productName: string; sizeLabel: string | null; colorName: string | null; imageUrl: string | null; unitPrice: string; quantity: number; lineTotal: string }[];
}
