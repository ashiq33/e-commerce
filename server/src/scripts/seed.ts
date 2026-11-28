// Seeds roles, permissions, store settings, size presets, colors, categories, brands, sample products,
// banners and a coupon. Safe to run more than once. It does NOT create any user or password:
// use `npm run create-admin` for that. Sample products have no photos: upload real ones in the admin panel.
import { prisma } from '../config/prisma';
import { PERMISSIONS, ROLE_DEFINITIONS } from '../config/permissions';
import { createProduct } from '../services/products';
import { productInputSchema } from '../validators';
import { slugify } from '../utils/slug';

export async function seedAccess() {
  for (const key of PERMISSIONS) await prisma.permission.upsert({ where: { key }, update: {}, create: { key } });
  for (const [name, def] of Object.entries(ROLE_DEFINITIONS)) {
    await prisma.role.upsert({
      where: { name },
      update: { label: def.label, permissions: { set: def.permissions.map((key) => ({ key })) } },
      create: { name, label: def.label, permissions: { connect: def.permissions.map((key) => ({ key })) } },
    });
  }
}

export async function seedStore() {
  await prisma.storeSettings.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      storeName: 'Lavish Things',
      tagline: 'Clothing, footwear, bags & accessories',
      announcementText: 'Free delivery on orders over ৳3,000',
      announcementActive: true,
      deliveryChargeDhaka: 60,
      deliveryChargeOutside: 120,
      freeDeliveryThreshold: 3000,
      lowStockThreshold: 5,
    },
  });

  const sizeSystems: Record<string, string[]> = {
    Clothing: ['S', 'M', 'L', 'XL', '2XL', '3XL'],
    Shoes: ['30', '31', '32', '33', '34', '35', '36', '37', '38', '39', '40', '41', '42'],
    Bags: ['Small', 'Medium', 'Large'],
    Accessories: ['One Size', 'Adjustable'],
  };
  let order = 0;
  for (const [name, labels] of Object.entries(sizeSystems)) {
    const existing = await prisma.sizeSystem.findUnique({ where: { name } });
    if (existing) continue;
    await prisma.sizeSystem.create({ data: { name, sortOrder: order++, options: { create: labels.map((label, i) => ({ label, sortOrder: i })) } } });
  }

  const colors = [['Black', '#111111'], ['White', '#FFFFFF'], ['Navy', '#1F2A44'], ['Brown', '#6B4A2F'], ['Beige', '#D9C9A8'], ['Olive', '#5B6236'], ['Tortoise', '#7A4B2A']];
  for (const [name, hex] of colors) await prisma.color.upsert({ where: { name }, update: {}, create: { name, hex } });

  for (const name of ['Nike', 'Adidas', 'Lavish Originals']) {
    await prisma.brand.upsert({ where: { name }, update: {}, create: { name, slug: slugify(name) } });
  }

  const cats: [string, string[]][] = [
    ["Men's Clothing", ['Shirts', 'T-Shirts', 'Trousers']],
    ["Women's Clothing", ['Kurtis', 'Tops']],
    ['Shoes & Footwear', ['Sneakers', 'Sandals']],
    ['Bags', ['Handbags', 'Backpacks']],
    ['Fashion Accessories', ['Wallets', 'Belts', 'Sunglasses']],
  ];
  let i = 0;
  for (const [name, subs] of cats) {
    const slug = slugify(name);
    const parent = await prisma.category.upsert({ where: { slug }, update: {}, create: { name, slug, sortOrder: i++ } });
    let j = 0;
    for (const sub of subs) {
      const s = slugify(sub);
      await prisma.category.upsert({ where: { slug: s }, update: {}, create: { name: sub, slug: s, parentId: parent.id, sortOrder: j++ } });
    }
  }

  if ((await prisma.banner.count()) === 0) {
    await prisma.banner.createMany({
      data: [
        { title: 'The New Season Edit', subtitle: 'Fresh arrivals in clothing, shoes and bags', linkUrl: '/new-arrivals', buttonLabel: 'Shop new arrivals', placement: 'HERO', sortOrder: 0 },
        { title: 'Footwear Offers', subtitle: 'Selected styles at special prices', linkUrl: '/offers', buttonLabel: 'View offers', placement: 'PROMO', sortOrder: 0 },
      ],
    });
  }
  if ((await prisma.navLink.count()) === 0) {
    await prisma.navLink.createMany({ data: [{ label: 'New Arrivals', href: '/new-arrivals', sortOrder: 0 }, { label: 'Offers', href: '/offers', sortOrder: 1 }] });
  }
  await prisma.coupon.upsert({ where: { code: 'WELCOME10' }, update: {}, create: { code: 'WELCOME10', type: 'PERCENT', value: 10, minOrder: 1000 } });
}

type V = { size?: string; color?: string; stock: number; price?: number };

export async function seedProducts() {
  const cat = async (slug: string) => (await prisma.category.findUniqueOrThrow({ where: { slug } })).id;
  const brand = async (name: string) => (await prisma.brand.findUniqueOrThrow({ where: { name } })).id;
  const color = async (name: string) => (await prisma.color.findUniqueOrThrow({ where: { name } })).id;

  const make = async (p: { name: string; sku: string; category: string; brand?: string; regular: number; sale?: number; short: string; desc: string; tags: string[]; featured?: boolean; isNew?: boolean; variants: V[] }) => {
    if (await prisma.product.findUnique({ where: { sku: p.sku } })) return;
    const variants = [];
    for (const v of p.variants) variants.push({ sizeLabel: v.size ?? null, colorId: v.color ? await color(v.color) : null, price: v.price ?? null, stock: v.stock, isActive: true });
    const input = productInputSchema.parse({
      name: p.name, sku: p.sku, categoryId: await cat(p.category), brandId: p.brand ? await brand(p.brand) : null,
      description: p.desc, shortDescription: p.short, regularPrice: p.regular, salePrice: p.sale ?? null, status: 'ACTIVE',
      isFeatured: p.featured ?? false, isNewArrival: p.isNew ?? false, tags: p.tags, variants,
    });
    await createProduct(input);
  };

  const clothing = (stocks: number[]) => ['S', 'M', 'L', 'XL', '2XL', '3XL'].slice(0, stocks.length).map((size, i) => ({ size, stock: stocks[i] }));

  await make({ name: 'Premium Casual Shirt', sku: 'LT-SHIRT-001', category: 'shirts', brand: 'Lavish Originals', regular: 1350, sale: 1200, short: 'Soft cotton casual shirt with a tailored fit.', desc: 'A everyday shirt in breathable cotton. Machine washable.', tags: ['shirt', 'casual', 'cotton'], featured: true, isNew: true,
    variants: [{ size: 'S', stock: 5 }, { size: 'M', stock: 8 }, { size: 'L', stock: 10 }, { size: 'XL', stock: 6, price: 1250 }, { size: '2XL', stock: 3, price: 1250 }] });
  await make({ name: 'Classic Cotton T-Shirt', sku: 'LT-TEE-001', category: 't-shirts', brand: 'Lavish Originals', regular: 850, short: 'Plain crew-neck tee in combed cotton.', desc: 'Comfortable everyday tee, pre-shrunk fabric.', tags: ['t-shirt', 'tee', 'cotton'], featured: true,
    variants: ['Black', 'White', 'Navy'].flatMap((c) => clothing([6, 8, 8, 5, 3]).map((v) => ({ ...v, color: c }))) });
  await make({ name: 'Slim Fit Chino Trousers', sku: 'LT-CHINO-001', category: 'trousers', regular: 1650, short: 'Stretch chinos with a slim fit.', desc: 'Stretch cotton twill chinos for work or weekends.', tags: ['trousers', 'chino', 'pants'],
    variants: [{ size: '30', stock: 4 }, { size: '32', stock: 6 }, { size: '34', stock: 6 }, { size: '36', stock: 3 }] });
  await make({ name: "Women's Cotton Kurti", sku: 'LT-KURTI-001', category: 'kurtis', brand: 'Lavish Originals', regular: 1450, sale: 1290, short: 'Printed cotton kurti with a relaxed fit.', desc: 'Lightweight cotton kurti, ideal for daily wear.', tags: ['kurti', 'women', 'cotton'], featured: true, isNew: true, variants: clothing([4, 7, 7, 4, 2]) });
  await make({ name: 'Nike Air Max Shoes', sku: 'LT-NIKE-AM-001', category: 'sneakers', brand: 'Nike', regular: 2800, sale: 2500, short: 'Cushioned everyday sneakers.', desc: 'Air cushioning and a breathable upper for all-day comfort.', tags: ['sneakers', 'nike', 'air max', 'shoes'], featured: true, isNew: true,
    variants: [{ size: '39', stock: 2 }, { size: '40', stock: 4 }, { size: '41', stock: 5 }, { size: '42', stock: 3, price: 2600 }] });
  await make({ name: 'Nike Running Shoes', sku: 'LT-NIKE-RUN-001', category: 'sneakers', brand: 'Nike', regular: 3200, short: 'Lightweight running shoes.', desc: 'Responsive foam midsole and mesh upper for running.', tags: ['running', 'nike', 'shoes'],
    variants: [{ size: '39', stock: 3 }, { size: '40', stock: 4 }, { size: '41', stock: 4 }, { size: '42', stock: 2 }] });
  await make({ name: 'Adidas Court Sneakers', sku: 'LT-ADI-CRT-001', category: 'sneakers', brand: 'Adidas', regular: 2950, short: 'Classic court-style sneakers.', desc: 'Leather-look upper with a durable rubber sole.', tags: ['adidas', 'sneakers', 'shoes'],
    variants: [{ size: '40', stock: 5 }, { size: '41', stock: 5 }, { size: '42', stock: 3 }] });
  await make({ name: 'Sports Shoes', sku: 'LT-SPORT-001', category: 'sneakers', brand: 'Lavish Originals', regular: 2500, short: 'Everyday sports shoes.', desc: 'Light, flexible and easy to clean.', tags: ['sports', 'shoes'], isNew: true,
    variants: [{ size: '39', stock: 2 }, { size: '40', stock: 4 }, { size: '41', stock: 5 }, { size: '42', stock: 3, price: 2600 }] });
  await make({ name: 'Leather Crossbody Handbag', sku: 'LT-BAG-001', category: 'handbags', brand: 'Lavish Originals', regular: 1800, short: 'Faux-leather handbag with adjustable strap.', desc: 'Roomy main compartment, zip pocket and adjustable strap.', tags: ['bag', 'handbag', 'women'], featured: true,
    variants: [{ size: 'Small', color: 'Black', stock: 4 }, { size: 'Medium', color: 'Black', stock: 5 }, { size: 'Medium', color: 'Brown', stock: 3 }, { size: 'Large', color: 'Brown', stock: 2, price: 2200 }] });
  await make({ name: 'Everyday Backpack', sku: 'LT-BAG-002', category: 'backpacks', regular: 1950, short: 'Water-resistant backpack with laptop sleeve.', desc: 'Padded straps, laptop sleeve and two side pockets.', tags: ['backpack', 'bag'], variants: [{ size: 'Medium', color: 'Black', stock: 6 }, { size: 'Large', color: 'Navy', stock: 4 }] });
  await make({ name: 'Leather Wallet', sku: 'LT-WAL-001', category: 'wallets', regular: 950, short: 'Slim bi-fold wallet.', desc: 'Card slots, note compartment and coin pocket.', tags: ['wallet', 'leather'], variants: [{ color: 'Black', stock: 12 }, { color: 'Brown', stock: 9 }] });
  await make({ name: 'Classic Leather Belt', sku: 'LT-BELT-001', category: 'belts', regular: 750, short: 'Adjustable leather belt.', desc: 'Pin buckle, trim-to-fit length.', tags: ['belt', 'leather'], variants: [{ size: 'Adjustable', color: 'Black', stock: 10 }, { size: 'Adjustable', color: 'Brown', stock: 8 }] });
  await make({ name: 'Aviator Sunglasses', sku: 'LT-SUN-001', category: 'sunglasses', regular: 1100, short: 'UV400 aviator sunglasses.', desc: 'Lightweight metal frame with UV400 lenses.', tags: ['sunglasses', 'aviator'], variants: [{ size: 'One Size', color: 'Black', stock: 7 }, { size: 'One Size', color: 'Tortoise', stock: 5 }] });
}

async function main() {
  await seedAccess();
  await seedStore();
  await seedProducts();
  console.log('Seed complete. Next: npm run create-admin');
}

if (require.main === module) {
  main()
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
