# Deployment guide – everything happens in your web browser

You need free accounts on: GitHub, Neon (database), Cloudinary (photos), Render (API), Vercel (website).
Order: GitHub → Neon → Cloudinary → Render → Vercel.

## 1. GitHub
1. Create a new empty repository (e.g. `lavish-things`).
2. Unzip `lavish-things.zip`. Upload the contents with "Add file → Upload files". GitHub accepts about 100 files per upload, so upload in batches: first the `server` folder, then the `client` folder, then `docs` and the loose files at the top (`render.yaml`, `package.json`, `README.md`, `.gitignore`, `.env.example`). Click "Commit changes" after each batch.
3. Check the repo shows `server/`, `client/`, `render.yaml` at the top level.

## 2. Neon (database)
neon.tech → new project → copy the **connection string** (starts with `postgresql://`, ends with `?sslmode=require`).

## 3. Cloudinary
Dashboard → copy **Cloud name**, **API Key**, **API Secret**.

## 4. Render (the API)
Render dashboard → New + → **Blueprint** → select your repo. Render reads `render.yaml` and asks for values:
* `DATABASE_URL` – the Neon string
* `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
* `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` – your owner login (password: 8+ characters, letters and numbers)

Keep the service name `lavish-things-api` (the website is pre-set to `https://lavish-things-api.onrender.com`; if Render gives a different address, see step 5).
After "Apply", open Logs. On first start you should see lines starting with `[bootstrap]` (tables are created automatically, then categories, then your admin). Then open `https://lavish-things-api.onrender.com/api/health` → `{"ok":true}`.

Optional: Environment → add `SEED_SAMPLE_PRODUCTS` = `true` **before the first start** to get sample products (without photos). Remove it afterwards.

## 5. Vercel (the website)
Add New → Project → your repo → **Root Directory: `client`** → Deploy. No environment variables are required.
If your Render address is not exactly `https://lavish-things-api.onrender.com`, edit `client/vercel.json` on GitHub (pencil icon) and replace that address in the two places; Vercel redeploys automatically.
Optional: add `VITE_SITE_URL` = your Vercel address (used in page metadata).

## 6. Finish
1. In Render → Environment: **delete `ADMIN_PASSWORD`** (and `SEED_SAMPLE_PRODUCTS`), add `CLIENT_URL` = your Vercel address, save (it redeploys).
2. Open your Vercel site → `/login` → sign in with the admin email/password → you land in `/admin`.
3. Upload photos, add products, place a test order, confirm it in Orders, check stock fell.

## If something fails
Render → Logs (API) or Vercel → Deployments → the failed build → Logs. Copy the red error text and send it to me; I will fix the code. The code has not been compiled before, so a first-deploy error is likely and normal.

## Notes
* Render free services sleep when idle (first visit can take ~1 minute). Use a paid plan for a real shop.
* Photos over ~4 MB may fail through Vercel; compress them.
* Neon free has limits; enable backups on a paid plan before real customers.
* Types are not checked during deployment (only syntax/imports); run `npm run typecheck` in `server/` or `client/` whenever you work on the code locally.
