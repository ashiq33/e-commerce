import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { hasSavedSession, interactiveLogin } from './auth';
import { submitBatchToBackend } from './client';
import { allocateCategoryQuotas, runPinduoduoDiscovery } from './scraper';

interface WorkerState {
  rotationIndex: number;
  lastRunAt: string | null;
  lastStatus: string;
  lastFound: number;
  nextRunAt: string | null;
}

const API_BASE_URL = process.env.API_BASE_URL || 'https://lavish-things-api.onrender.com';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || '';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const STORAGE_STATE_PATH = process.env.STORAGE_STATE_PATH || '.session/pinduoduo-state.json';
const STATE_PATH = '.session/state.json';
const HISTORY_PATH = '.session/history.json';
const LOCK_PATH = '.session/worker.lock';
const TARGET_COUNT = Math.max(1, Number(process.env.TARGET_COUNT_PER_RUN || 25));
const INTERVAL_HOURS = Math.max(1, Number(process.env.SCHEDULE_INTERVAL_HOURS || 24));
const HEADLESS = process.env.HEADLESS_SCRAPE !== 'false';
const DELAY_MS = Math.max(800, Number(process.env.REQUEST_DELAY_MS || 1800));
const MAX_DETAIL_PER_CAT = Math.max(3, Number(process.env.MAX_DETAIL_FETCHES_PER_CATEGORY || 10));

function readState(): WorkerState {
  try {
    if (fs.existsSync(STATE_PATH)) return JSON.parse(fs.readFileSync(STATE_PATH, 'utf8')) as WorkerState;
  } catch {
    // ignore corrupt state
  }
  return { rotationIndex: 0, lastRunAt: null, lastStatus: 'IDLE', lastFound: 0, nextRunAt: null };
}

function writeState(state: WorkerState) {
  const dir = path.dirname(path.resolve(STATE_PATH));
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2));
}

function acquireLock(): boolean {
  const dir = path.dirname(path.resolve(LOCK_PATH));
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (fs.existsSync(LOCK_PATH)) return false;
  fs.writeFileSync(LOCK_PATH, String(process.pid));
  return true;
}

function releaseLock() {
  try {
    if (fs.existsSync(LOCK_PATH)) fs.unlinkSync(LOCK_PATH);
  } catch {
    // ignore
  }
}

async function executeRunOnce() {
  if (!hasSavedSession(STORAGE_STATE_PATH)) {
    console.log('Status: AWAITING_AUTH — No local Pinduoduo session found. Run `npm run login` first.');
    const s = readState();
    writeState({ ...s, lastStatus: 'AWAITING_AUTH', lastRunAt: new Date().toISOString() });
    return;
  }
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
    console.error('Missing ADMIN_EMAIL or ADMIN_PASSWORD in worker/.env (required to submit to live backend).');
    process.exitCode = 1;
    return;
  }
  if (!acquireLock()) {
    console.log('Another sourcing run is already in progress (lockfile active). Skipping.');
    return;
  }

  try {
    const state = readState();
    const quotas = allocateCategoryQuotas(TARGET_COUNT, state.rotationIndex);
    console.log(`[${new Date().toISOString()}] Starting sourcing run (rotation #${state.rotationIndex})`, quotas);

    const scrape = await runPinduoduoDiscovery({
      storageStatePath: STORAGE_STATE_PATH,
      historyPath: HISTORY_PATH,
      quotas,
      headless: HEADLESS,
      delayMs: DELAY_MS,
      maxDetailFetchesPerCategory: MAX_DETAIL_PER_CAT,
    });

    console.log(
      `Discovered: ${scrape.products.length} | Sold-out skipped: ${scrape.soldOutSkipped} | Dupes skipped: ${scrape.duplicateSkipped} | Rate-limited pages: ${scrape.rateLimitedCount}`,
    );

    if (scrape.authExpired) {
      console.log(scrape.message || 'AWAITING_AUTH: Session expired. Run `npm run login`.');
      writeState({
        ...state,
        lastRunAt: new Date().toISOString(),
        lastStatus: 'AWAITING_AUTH',
        lastFound: scrape.products.length,
        nextRunAt: new Date(Date.now() + INTERVAL_HOURS * 3600_000).toISOString(),
      });
      return;
    }

    if (scrape.products.length === 0) {
      console.log(`Shortfall: 0 of ${TARGET_COUNT} qualified products found. Nothing submitted.`);
      writeState({
        ...state,
        lastRunAt: new Date().toISOString(),
        lastStatus: 'SHORTFALL',
        lastFound: 0,
        nextRunAt: new Date(Date.now() + INTERVAL_HOURS * 3600_000).toISOString(),
      });
      return;
    }

    console.log(`Submitting ${scrape.products.length} qualified product(s) to ${API_BASE_URL} in Review Mode...`);
    const result = await submitBatchToBackend({
      apiBaseUrl: API_BASE_URL,
      adminEmail: ADMIN_EMAIL,
      adminPassword: ADMIN_PASSWORD,
      products: scrape.products,
    });

    console.log('Backend response:', JSON.stringify(result, null, 2));
    writeState({
      rotationIndex: state.rotationIndex + 1,
      lastRunAt: new Date().toISOString(),
      lastStatus: result.status || 'COMPLETED',
      lastFound: scrape.products.length,
      nextRunAt: new Date(Date.now() + INTERVAL_HOURS * 3600_000).toISOString(),
    });
  } finally {
    releaseLock();
  }
}

async function startDaemon() {
  console.log(`Local Playwright Sourcing Worker daemon started (every ${INTERVAL_HOURS}h, target ${TARGET_COUNT} items/run).`);
  const tick = async () => {
    const state = readState();
    if (!state.nextRunAt || new Date(state.nextRunAt).getTime() <= Date.now()) {
      await executeRunOnce().catch((err) => console.error('Scheduled run error:', err));
    }
  };
  await tick();
  const timer = setInterval(() => void tick(), 60_000);
  const shutdown = () => {
    clearInterval(timer);
    releaseLock();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

async function main() {
  const cmd = process.argv[2] || 'status';
  if (cmd === 'login') {
    await interactiveLogin(STORAGE_STATE_PATH);
  } else if (cmd === 'run-once') {
    await executeRunOnce();
  } else if (cmd === 'start') {
    await startDaemon();
  } else {
    const state = readState();
    console.log(JSON.stringify({
      sessionConfigured: hasSavedSession(STORAGE_STATE_PATH),
      apiBaseUrl: API_BASE_URL,
      targetCountPerRun: TARGET_COUNT,
      scheduleIntervalHours: INTERVAL_HOURS,
      ...state,
    }, null, 2));
  }
}

main().catch((err) => {
  console.error('Worker error:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
