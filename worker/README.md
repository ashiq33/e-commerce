# Lavish Things — Local Playwright Sourcing Worker

Runs Playwright + Chromium on your local computer or VPS using your own authenticated Pinduoduo session (`.session/pinduoduo-state.json`, strictly gitignored with `0600` permissions) and submits qualified products directly into your live **Lavish Things** backend (`https://lavish-things-api.onrender.com`) in **Review Mode (`autoPublish: false`)**.

## Setup (one-time)

```bash
cd worker
npm install
npm run install-browser
cp .env.example .env
# Edit .env and fill ADMIN_EMAIL and ADMIN_PASSWORD
```

## Sign In to Pinduoduo (interactive browser)

```bash
npm run login
```
A visible Chromium window opens `mobile.pinduoduo.com/login.html`. Sign in with your phone number or QR code. Once signed in, the session is saved locally to `.session/pinduoduo-state.json` (never logged, never committed).

## Run & Schedule

- **Single sourcing test (25 items across 6 categories):**
  ```bash
  npm run run-once
  ```
- **Start persistent 24-hour scheduled daemon:**
  ```bash
  npm start
  ```
- **Check status:**
  ```bash
  npm run status
  ```
- **Run tests:**
  ```bash
  npm test
  ```

All qualified products appear automatically at **`https://e-commerce-neon-five-84.vercel.app/admin/sourcing-agent`** in **Review Mode** (`autoPublish: false`).
