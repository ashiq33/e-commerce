# Lavish Things – REST API

Base URL: `http://localhost:4000/api` (locally). Errors always look like
`{ "error": { "message": "...", "code": "...", "details": ... } }`. Money values are strings (`"1250.00"`).

**Cookies & CSRF.** Log in once; the browser keeps an HTTP-only session cookie (send requests with `credentials: 'include'`).
For every `POST/PUT/PATCH/DELETE`: first `GET /csrf` → `{ csrfToken }`, then send header `X-CSRF-Token: <token>`.

## Auth
| Method | Path | Notes |
|---|---|---|
| GET | `/csrf` | Issues CSRF token |
| POST | `/auth/register` | `{name, phone, email?, password}` → customer account + session |
| POST | `/auth/login` | `{identifier (email or phone), password}` |
| POST | `/auth/logout` | |
| GET | `/auth/me` | `{user}` or `{user:null}` (includes role + permissions) |
| PATCH | `/auth/profile` · POST `/auth/change-password` | signed-in |

## Public storefront
| Method | Path | Notes |
|---|---|---|
| GET | `/settings/public`, `/navigation`, `/categories`, `/brands`, `/banners?placement=HERO|PROMO` | |
| GET | `/products` | `q, category, brand, size, color, minPrice, maxPrice, featured, isNew, onSale, inStock, sort(newest|price_asc|price_desc|relevance), page, limit` |
| GET | `/products/best-sellers` · `/products/:slug` · `/products/:slug/related` | |
| GET | `/reviews/featured` | latest approved 4–5★ reviews (home page) |
| GET/POST | `/products/:slug/reviews` | POST needs login; reviews appear after admin approval |
| GET | `/search/suggest?q=` | autocomplete (≤8, with image, price, sizes, relevance) |
| GET | `/search?q=&...filters` | same filters as `/products`, relevance sort |
| GET | `/search/popular` | popular search terms |
| POST | `/cart/validate` | `{items:[{variantId,quantity}], district?, couponCode?}` → live prices, stock issues, totals |
| GET | `/checkout/config` | available payment methods (only COD until a provider is registered), divisions, delivery charges |
| POST | `/orders` | place order (guest or signed-in) |
| POST | `/orders/track` | `{orderNumber, phone}` |
| POST | `/newsletter` | `{email}` |
| GET | `/sitemap.xml` | |

## Customer account (login required)
`GET /account/orders` · `POST /account/orders/:orderNumber/cancel` (pending only) · `GET/POST /account/addresses` · `DELETE /account/addresses/:id` · `GET/PUT /account/cart`

## Admin (`/admin/...`, staff only; permission in brackets)
* `GET /dashboard` [reports:read]
* Products [products:read/write/delete]: `GET/POST /products`, `GET/PUT/DELETE /products/:id`, `PATCH /products/:id/flags`
* Images [products:write]: `POST /uploads` (multipart field `images`, up to 10), `DELETE /uploads {publicId}`
* Catalog [catalog:write]: `/categories` (+ `PUT /categories/reorder`), `/brands`, `/colors`, `/size-systems`
* Inventory [inventory:read/write]: `GET /inventory?filter=low|out`, `GET /inventory/transactions`, `POST /inventory/adjust {variantId, mode: set|add|remove, quantity, reason}`
* Orders [orders:read/write]: `GET /orders` (filters `q,status,paymentMethod,paymentStatus,customerId,from,to`), `GET /orders/export.csv`, `GET /orders/:id`, `GET /orders/:id/invoice` (printable HTML), `PATCH /orders/:id/status|payment|notes`
* Customers [customers:read/write]: `GET /customers`, `GET /customers/:id`, `PATCH /customers/:id {isActive}`
* Content/settings [settings:write]: `/settings`, `/banners`, `/nav-links`, `/coupons`, `/newsletter`
* Reviews [products:write]: `GET /reviews`, `PATCH/DELETE /reviews/:id`
* Staff [users:manage]: `GET/POST /users`, `PATCH /users/:id`
* Audit [audit:read]: `GET /audit-logs`
