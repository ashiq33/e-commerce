// Runs on every start of the API (see "start:prod"). Safe to repeat. It lets you deploy WITHOUT any command line:
//  * keeps roles/permissions up to date
//  * on the very first start only: creates default categories, size presets, colors, brands, banners
//  * if SEED_SAMPLE_PRODUCTS=true and there are no products yet: adds the sample products
//  * if ADMIN_EMAIL + ADMIN_PASSWORD are set and that user does not exist: creates a Super Admin
//  * if ADMIN_RESET=true is also set for an existing ADMIN_EMAIL: updates its passwordHash and ensures SUPER_ADMIN role
import { prisma } from '../config/prisma';
import { hashPassword } from '../services/auth';
import { passwordSchema } from '../validators';
import { seedAccess, seedProducts, seedStore } from './seed';

async function main() {
  const firstBoot = (await prisma.role.count()) === 0;
  await seedAccess();
  if (firstBoot) {
    await seedStore();
    console.log('[bootstrap] First start: created default categories, sizes, colors, brands and banners.');
  }
  if (process.env.SEED_SAMPLE_PRODUCTS === 'true' && (await prisma.product.count()) === 0) {
    await seedProducts();
    console.log('[bootstrap] Added sample products.');
  }

  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) {
    console.log('[bootstrap] ADMIN_EMAIL / ADMIN_PASSWORD not set: no admin created.');
    return;
  }

  const check = passwordSchema.safeParse(password);
  const existing = await prisma.user.findUnique({ where: { email } });
  const role = await prisma.role.findUniqueOrThrow({ where: { name: 'SUPER_ADMIN' } });

  if (existing) {
    if (process.env.ADMIN_RESET === 'true') {
      if (!check.success) {
        console.error(`[bootstrap] ADMIN_PASSWORD was rejected (${check.error.issues[0].message}). Password NOT updated.`);
        return;
      }
      await prisma.user.update({
        where: { id: existing.id },
        data: { passwordHash: await hashPassword(password), roleId: role.id, isActive: true },
      });
      await prisma.auditLog.create({
        data: { userId: existing.id, action: 'staff.reset_bootstrap', entity: 'User', entityId: existing.id, meta: { role: 'SUPER_ADMIN' } },
      });
      console.log(`[bootstrap] Updated password for ${email}. Now DELETE ADMIN_PASSWORD and ADMIN_RESET in Render.`);
    } else {
      console.log('[bootstrap] Admin account already exists: nothing changed.');
    }
    return;
  }

  if (!check.success) {
    console.error(`[bootstrap] ADMIN_PASSWORD was rejected (${check.error.issues[0].message}). Admin NOT created: fix the variable and redeploy.`);
    return;
  }
  const user = await prisma.user.create({ data: { name: process.env.ADMIN_NAME?.trim() || 'Owner', email, passwordHash: await hashPassword(password), roleId: role.id } });
  await prisma.auditLog.create({ data: { userId: user.id, action: 'staff.create_bootstrap', entity: 'User', entityId: user.id, meta: { role: 'SUPER_ADMIN' } } });
  console.log(`[bootstrap] Created Super Admin ${email}. Now DELETE the ADMIN_PASSWORD variable in Render.`);
}

main()
  .catch((e) => {
    console.error('[bootstrap] failed', e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
