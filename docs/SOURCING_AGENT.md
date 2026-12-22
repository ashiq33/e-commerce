# Lavish Things — Autonomous Pinduoduo Sourcing Agent

This extension integrates directly into the existing **Lavish Things** monorepo (`ashiq33/e-commerce`):

- **Backend**: `server/src/services/sourcing/` + `server/src/routes/admin.sourcing.routes.ts`
- **Database**: 3 new additive models in `server/prisma/schema.prisma` (`SourcingAgentConfig`, `SourcingRun`, `SourcingCandidate`) — zero changes to existing product, order, or user tables.
- **Admin Dashboard**: `client/src/admin/pages/SourcingAgent.tsx`, mounted at `/admin/sourcing-agent`.

## 1. Pricing Engine Formula (Exact)

```text
Product Cost (BDT)   = RMB Price × 20
Shipping Cost (BDT)  = Estimated/Verified Weight (KG) × 900
Total Landed Cost    = Product Cost + Shipping Cost
Profit (45%)         = Total Landed Cost × 0.45
Final Selling Price  = ceil(Total Landed Cost × 1.45)
```

- Uses integer-scaled arithmetic to prevent floating-point rounding drift.
- Weight estimator assigns product-specific estimates (accessories < T-shirts < jeans/jackets < sneakers/boots), always preferring supplier-provided weight (`VERIFIED`) when available.

## 2. Environment Variables (`server/.env` / Render)

All new variables are optional so existing deployments keep running untouched:

| Variable | Description |
| :--- | :--- |
| `SOURCING_AGENT_ENABLED` | Set to `true` to enable the persistent DB-backed recurring scheduler on startup. |
| `SOURCING_AI_PROVIDER` | `gemini` or `openai` (optional; falls back cleanly to deterministic normalization). |
| `SOURCING_AI_API_KEY` | API key for the chosen vision-capable model. |
| `SOURCING_AI_MODEL` | Optional model override (defaults: `gemini-2.0-flash` or `gpt-4o-mini`). |
| `SOURCING_PINDUODUO_STORAGE_STATE` | Path to a valid Playwright `storageState.json` after signing in to Pinduoduo manually. |
| `SOURCING_CRON_SECRET` | Shared secret for `POST /api/admin/sourcing/cron-trigger` (GitHub Actions / Render Cron Job). |

## 3. Setup & Deployment Steps

1. Apply the additive Prisma schema changes to Neon PostgreSQL:
   ```bash
   cd server
   npm run db:sync
   ```
2. Run the unit tests to verify pricing, weights, rotation, and deduplication:
   ```bash
   npm test
   ```
3. Deploy `server/` (Render) and `client/` (Vercel) as usual.
4. Open **`https://e-commerce-neon-five-84.vercel.app/admin/sourcing-agent`**.
   - **Review Mode is enabled by default (`autoPublish: false`)** so you can inspect titles, weights (`VERIFIED` vs `ESTIMATED`), and BDT pricing before approving items.
   - Click **Enable Auto-Publish** once you approve the initial setup.

## 4. Pinduoduo Access Compliance

The Playwright connector (`server/src/services/sourcing/pinduoduoConnector.ts`) **never bypasses CAPTCHA, login verification, or anti-bot restrictions**. When Pinduoduo requests login or human verification, the run pauses cleanly with status `AWAITING_AUTH` and waits for you to refresh `SOURCING_PINDUODUO_STORAGE_STATE`.
