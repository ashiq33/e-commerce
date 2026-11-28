# Lavish Things – E-commerce (clothing, footwear, bags, accessories)

Full-stack shop for a real retail store, prices in Bangladeshi Taka (৳).

> **Status:** Backend API, customer storefront and admin dashboard are all written. The code has **not yet been compiled, type-checked against its libraries, or run** (the environment it was written in had no internet, so `npm install` was impossible). Only a syntax check of every file and a run of the pure helper functions were executed – follow the "First run checklist" below and fix/report anything it shows. Nothing is deployed or on GitHub yet.

See `docs/ARCHITECTURE.md` (design, database, stock policy, security, roadmap) and `docs/API.md` (all endpoints).

## Technologies
Node.js, Express, TypeScript, Prisma ORM, PostgreSQL (pg_trgm + fuzzystrmatch search), Zod, Argon2, JWT cookies, Cloudinary, Vitest + Supertest. (Planned for client: React, Vite, Tailwind, shadcn/ui, Framer Motion, React Three Fiber, TanStack Query.)

## 1. Prerequisites
* **Node.js 20+** – https://nodejs.org (check: `node -v`)
* **PostgreSQL 14+** – https://www.postgresql.org/download/ (or a free hosted one: Neon, Supabase, Render, Railway). It must allow `CREATE EXTENSION pg_trgm` and `fuzzystrmatch` (all the above do).
* **Git** – https://git-scm.com
* A free **Cloudinary** account (for product photos)

## 2. Install
```bash
git clone <your-repo-url> lavish-things     # or just open the folder you downloaded
cd lavish-things
npm install                                  # installs the server (creates package-lock.json: commit it)
```

## 3. Configure environment variables
```bash
cd server
cp .env.example .env          # Windows: copy .env.example .env
```
Open `server/.env` in a text editor and fill in:
* `DATABASE_URL` – e.g. `postgresql://postgres:YOURPASSWORD@localhost:5432/lavish_things`
* `JWT_SECRET` – run `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` and paste the output
* `CLIENT_URL` – `http://localhost:5173` for local development
* `CLOUDINARY_*` – from Cloudinary Dashboard → "API Keys"

Never commit `.env` (it is already in `.gitignore`).

## 4. Create the database
```bash
# local PostgreSQL: create an empty database once
createdb lavish_things          # or use pgAdmin/your host's dashboard
```

## 5. Migrations, extensions, seed (inside `server/`)
```bash
npm run db:sync       # creates/updates the tables (prisma db push) + installs search extensions
npm run bootstrap     # roles, categories, size presets, colors, banners (SEED_SAMPLE_PRODUCTS=true adds sample products)
```
In production this all runs automatically on every start (`npm run start:prod`). No manual commands are needed to deploy: see **docs/DEPLOYMENT.md**.

## 6. Create the first admin (securely)
Then sign in at `http://localhost:5173/login` and you are taken to `/admin`.
```bash
npm run create-admin
```
It asks for name, email, role (press Enter for `SUPER_ADMIN`) and a password typed hidden. No password is stored in any file.

## 7. Run locally
```bash
npm run dev           # API on http://localhost:4000 ; check http://localhost:4000/api/health
```
In a second terminal window, start the storefront:
```bash
cd client
cp .env.example .env     # leave the values empty for local development
npm run dev              # open http://localhost:5173
```
Vite forwards `/api` calls to the API on port 4000, so no CORS or cookie setup is needed locally.

## First run checklist (do this before anything else)
1. `npm install` finishes without errors.
2. `npm run typecheck` (in `server/`) – fix or send me any TypeScript errors.
3. `npm run db:sync` then `npm run bootstrap`. Then in `client/`: `npm run typecheck` and `npm test` (small format tests).
4. `npm test` – unit tests should pass (integration tests are skipped until step below).
5. Integration tests: create a **separate empty** database `lavish_test`, then
   ```bash
   # macOS/Linux
   export DATABASE_URL_TEST="postgresql://postgres:PASSWORD@localhost:5432/lavish_test"
   DATABASE_URL=$DATABASE_URL_TEST npx prisma db push
   DATABASE_URL=$DATABASE_URL_TEST npm run db:extensions
   npm test
   ```
   (Windows PowerShell: `$env:DATABASE_URL_TEST="..."; $env:DATABASE_URL=$env:DATABASE_URL_TEST; npx prisma migrate deploy; npm run db:extensions; npm test`.) These tests cover registration, admin authorization, CSRF, typo search, overselling, stock deduction/restore, manual adjustments and order tracking.

## 8. Put the project on GitHub
```bash
cd lavish-things
git init
git add .
git status                      # make sure .env is NOT listed
git commit -m "Lavish Things backend"
# create an empty repo on github.com (no README), then:
git remote add origin https://github.com/YOUR-USER/lavish-things.git
git branch -M main
git push -u origin main
```

## 9–10. Deployment
Follow **docs/DEPLOYMENT.md** (GitHub → Neon database → Render API → Vercel website).

## SEO limits (important)
The storefront sets titles, descriptions, canonical links, Open Graph tags and Product structured data in the browser. Google runs JavaScript, so search indexing works, but Facebook/WhatsApp link previews do **not**, so shared product links will show the generic preview. Fixing this needs server-side or pre-rendering (a Stage 4 option).

## 11. Cloudinary
Create account → Dashboard shows Cloud name, API Key, API Secret → put them in `server/.env`. Uploads go to the `lavish-things/` folder; the database stores URL + public id. Delivery optimisation: the client will insert `f_auto,q_auto,w_<width>` into Cloudinary URLs for responsive, optimised images.

## 12. Custom domain
Buy a domain, then: Vercel → Project → Domains → add `www.yourshop.com` (follow the DNS records it shows); Render → Service → Custom Domains → add `api.yourshop.com`. Update `CLIENT_URL`, `COOKIE_DOMAIN` and redeploy.

## 13. Backups
Enable automated daily backups in your database host. Manual backup: `pg_dump "$DATABASE_URL" -Fc -f backup.dump`; restore: `pg_restore -d "$DATABASE_URL" --clean backup.dump`. Keep copies off the server and test a restore occasionally.

## Admin dashboard (`/admin`)
Sections appear according to the signed-in role (Super Admin, Admin, Order Manager, Inventory Manager): dashboard with sales chart, orders (filters, status changes, payment status, notes, invoice printing, CSV export), products (variant/size/color/stock editor, Cloudinary image upload, publish/unpublish, featured), inventory (adjustments + history), customers, categories/brands/colors/size presets, banners, navigation links, coupons, store settings (delivery charges, free-delivery threshold, low-stock threshold, social links, SEO, Google Analytics / Facebook Pixel IDs), staff accounts and the audit log. The currency is fixed to ৳ BDT.

## Payments
Only **Cash on Delivery** is active. bKash/Nagad are *architecturally prepared* (`server/src/config/payments.ts`): they appear at checkout only after a provider class is implemented, registered and configured. They are not implemented yet.

## Good to know
* Sample products have **no photos** – upload real ones in the admin once the dashboard exists (or via `POST /api/admin/uploads`).
* Stock policy: deducted when an order is **confirmed**, restored on cancel/return (details in `docs/ARCHITECTURE.md`).
* Not yet included: password reset, email/SMS notifications, 2FA, payment gateways.
