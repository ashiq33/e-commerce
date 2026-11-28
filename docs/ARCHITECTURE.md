# Lavish Things – Architecture, Database Design & Roadmap

## 1. Big picture (for beginners)

```
 Customer's phone/PC ──► client/  (React app, hosted on Vercel)
                              │  calls  https://api.yourshop.com/api/...
                              ▼
                         server/  (Express API, hosted on Render/Railway)
                              │            │
                              ▼            ▼
                       PostgreSQL        Cloudinary
                    (all shop data)   (product photos)
```

* **client/** – what people see (storefront + `/admin`). It never talks to the database directly.
* **server/** – the only thing allowed to read/write data. It checks every request (who are you? are you allowed? is this valid?) and **recalculates prices and stock itself**; it never trusts numbers from the browser.
* **PostgreSQL** – stores products, stock, orders, customers.
* **Cloudinary** – stores photos; the database only keeps each photo's URL and id.

## 2. Server folder map

| Folder | What lives there |
|---|---|
| `server/prisma/schema.prisma` | The database design (tables and relations) |
| `server/src/scripts/` | `bootstrap.ts` (runs on every start: tables' roles, first-start catalog, first admin), `seed.ts`, `createAdmin.ts` |
| `server/prisma/sql/extensions.sql` | Search extensions + "stock can't be negative" rule |
| `server/src/config/` | Environment variables, Prisma client, Cloudinary, permissions list, payment-provider registry |
| `server/src/middleware/` | Login check, permission check, CSRF, rate limits, upload limits, error formatting |
| `server/src/validators/` | Zod rules that every incoming request must pass |
| `server/src/services/` | The business logic (products, search, cart, orders, stock, analytics). Routes stay thin. |
| `server/src/routes/` | URL → function wiring (`/api/...`) |
| `server/src/utils/` | Money (Decimal), pricing maths, phone, CSV, slugs, dates |
| `server/src/tests/` | Unit tests (no DB) and integration tests (need a test DB) |

## 3. Database design

All money columns are `Decimal(12,2)`; code uses `Prisma.Decimal` (never floats).

```
Role ─< User >─ Address              Category (self-parent: sub-categories)
 │ └─ Permission (many-to-many)         │
 │                                      ▼
User ─< Order >─< OrderItem >─ ProductVariant >─ Inventory
         │  └─< OrderStatusHistory         │          ▲
         └─< Payment                       │   InventoryTransaction (history of every stock change)
Coupon ─< Order                             ▼
                                    Product >─ Brand
Color ─< ProductVariant                │ └─< ProductImage (optionally tied to a Color)
SizeSystem ─< SizeOption               └─< Review

Cart ─< CartItem >─ ProductVariant       Banner · NavLink · StoreSettings (1 row)
NewsletterSubscriber · AuditLog · SearchTerm (popular searches)
```

Key design decisions

* **Variants** – every product has ≥1 `ProductVariant`. A variant = (size label, color, optional price override, active flag, stock). A product with no sizes/colors has one variant with `sizeLabel = null`. Size labels are free text, so *any* size system works; `SizeSystem/SizeOption` are only convenient presets for the admin form (Clothing, Shoes, Bags, Accessories seeded).
* **Price rule** – variant price (if set) → else product sale price → else regular price. `Product.currentPrice` caches `sale ?? regular` for fast filtering/sorting.
* **Order snapshots** – `OrderItem` copies product name, SKU, size, color, price, image at purchase time, so later edits/deletes never change history.
* **Products with orders are archived, not deleted.**

### Stock policy (the "clearly defined policy")

1. Placing an order checks stock but **does not reserve** it (status `PENDING`).
2. Stock is **deducted exactly once** when an admin moves the order to `CONFIRMED` (or later, if it skipped that). If stock ran out meanwhile, confirming fails and the order stays pending.
3. Stock is **restored exactly once** when an order that had stock deducted becomes `CANCELLED` or `RETURNED`.
4. "Exactly once" is enforced by `Order.stockDeducted` flipped with a conditional `UPDATE … WHERE stockDeducted = false`, plus a row lock (`SELECT … FOR UPDATE`) on the inventory row and a database `CHECK (quantity >= 0)`.
5. Every change writes an `InventoryTransaction` (variant, previous qty, new qty, change, reason, admin, order, time).

Allowed status moves: `PENDING→CONFIRMED|CANCELLED`, `CONFIRMED→PROCESSING|SHIPPED|CANCELLED`, `PROCESSING→SHIPPED|CANCELLED`, `SHIPPED→DELIVERED|RETURNED|CANCELLED`, `DELIVERED→RETURNED`. COD orders become `PAID` when delivered.

## 4. Security measures in the server

* Passwords hashed with **Argon2id**; login uses constant-ish timing for unknown users.
* Session = signed JWT in an **HTTP-only, Secure (in production), SameSite** cookie, 7 days. The user is re-loaded from the DB on every request, so disabling a user takes effect immediately.
* **RBAC**: roles → permissions (`products:write`, `orders:write`, …). Super Admin passes all checks.
* **CSRF**: double-submit token (`GET /api/csrf`, header `X-CSRF-Token`) on every POST/PUT/PATCH/DELETE.
* **Rate limits** on all routes, stricter on login, search, order tracking, order creation, newsletter.
* **Validation** with Zod on every input; Helmet security headers; CORS locked to `CLIENT_URL`; JSON body ≤ 1 MB; uploads ≤ 5 MB images only.
* SQL: Prisma parameterises everything; the few raw queries use tagged templates (parameters, not string concatenation).
* CSV export neutralises spreadsheet formula injection; invoice HTML is escaped.
* Order tracking needs order number **and** phone; wrong combos return the same "not found".
* Audit log for logins, product/stock/order/settings/staff changes.
* No default admin: the first admin is created interactively with `npm run create-admin`.

Not done (be aware): account lockout after repeated failures beyond rate limiting, email/SMS verification, password-reset flow (needs an email/SMS provider), 2FA.

## 5. Search design

`rankProducts()` (server/src/services/search.ts) scores real products in SQL using `pg_trgm` + `fuzzystrmatch` (prefix, trigram, edit distance, transposition floor). Verified-by-design examples: `Nik`, `Niki`, `Nkie shoes`, `Nik shos` all target "Nike …" products (integration test included – run it to confirm on your database). It scans active products on each query, which is fine for a small shop (hundreds–low thousands of products). If the catalogue grows much larger, precompute a search-document column with a GIN trigram index.

## 6. Roadmap / status

| Stage | Scope | Status |
|---|---|---|
| 0 | Architecture, DB design, roadmap (this document) | ✅ |
| 1 | **Backend**: schema, auth, RBAC, products + variants, Cloudinary upload, inventory, search, cart validation, orders + stock policy, admin APIs, analytics, settings, seed, tests | ✅ written — **not yet compiled or run** (see README "First run checklist") |
| 2 | **Storefront** (React/Vite/Tailwind): home with lazy-loaded 3D hero + static fallback, listing/filters, autocomplete search, product page (zoom, variants), cart, checkout (COD), order tracking, login/register/account, SEO tags | ✅ written — **not yet compiled or run**. Not included: address book UI, review submission form, a Bengali language option |
| 3 | **Admin dashboard** (`client/src/admin`): dashboard chart, product/variant editor with image upload, inventory + history, orders (print/CSV), customers, categories/brands/colors/sizes, banners, nav links, coupons, settings, staff, audit log | ✅ written — **not yet compiled or run** |
| 4 | Verification & polish: run install/typecheck/build/tests, fix errors, browser test of every workflow on desktop and mobile, pre-rendering for social previews | ⏳ needs a machine with internet |

## 7. Storefront notes (client/)

* Vite + React + TypeScript + Tailwind. UI primitives in `src/components/ui` follow shadcn/ui conventions (cva + `cn`) but are hand-written, not generated by the shadcn CLI.
* `src/lib/api.ts` handles cookies and the CSRF token. `src/context/CartContext.tsx` stores only variant ids and quantities (in the browser; synced to the server for signed-in customers). Names, prices and stock always come from `POST /cart/validate`.
* 3D: `Hero3D.tsx` (React Three Fiber) is a separate lazy chunk. It loads only on screens ≥768px, with WebGL, enough CPU/memory, no data-saver and no reduced-motion preference. Everyone else sees the CSS `StaticHero`.
* Testimonials on the home page show real, admin-approved reviews only (hidden when there are none).
