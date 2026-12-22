import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const LOGIN_URL = 'https://mobile.pinduoduo.com/login.html';
const HOME_URL = 'https://mobile.pinduoduo.com/index.html';

export function ensureParentDir(filePath: string) {
  const dir = path.dirname(path.resolve(filePath));
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
}

export function hasSavedSession(storageStatePath: string): boolean {
  try {
    const abs = path.resolve(storageStatePath);
    if (!fs.existsSync(abs)) return false;
    const raw = fs.readFileSync(abs, 'utf8');
    const parsed = JSON.parse(raw) as { cookies?: unknown[] };
    return Array.isArray(parsed.cookies) && parsed.cookies.length > 0;
  } catch {
    return false;
  }
}

/**
 * Opens a visible Chromium window so the user can sign in to Pinduoduo directly
 * via phone number or QR code. Saves the authenticated Playwright storageState
 * locally with owner-only (0600) permissions — never logs cookies or tokens.
 */
export async function interactiveLogin(storageStatePath: string): Promise<void> {
  ensureParentDir(storageStatePath);
  const absPath = path.resolve(storageStatePath);

  console.log('Opening Chromium window for Pinduoduo sign-in...');
  console.log('Please complete Phone or QR code login in the browser window.');

  const browser = await chromium.launch({ headless: false });
  try {
    const context = await browser.newContext({
      locale: 'zh-CN',
      viewport: { width: 430, height: 844 },
    });
    const page = await context.newPage();
    await page.goto(LOGIN_URL, { waitUntil: 'domcontentloaded', timeout: 45_000 });

    const deadline = Date.now() + 5 * 60 * 1000; // 5 minutes to complete sign-in
    let signedIn = false;

    while (Date.now() < deadline) {
      await page.waitForTimeout(2000);
      const url = page.url();
      const onAuthPage = /login\.html|psnl_verification|verify|captcha/i.test(url);
      if (!onAuthPage && url.includes('pinduoduo.com')) {
        // Confirm the user actually landed on an authenticated page
        const cookies = await context.cookies();
        if (cookies.some((c) => c.domain.includes('pinduoduo.com'))) {
          signedIn = true;
          break;
        }
      }
    }

    if (!signedIn) {
      console.log('Sign-in was not completed within 5 minutes. No session file was written.');
      return;
    }

    // Visit homepage briefly to let session cookies finalize
    await page.goto(HOME_URL, { waitUntil: 'domcontentloaded', timeout: 20_000 }).catch(() => undefined);
    await context.storageState({ path: absPath });
    try {
      fs.chmodSync(absPath, 0o600);
    } catch {
      // Windows does not use POSIX chmod; file stays inside gitignored .session/
    }
    console.log(`Authenticated session saved securely to ${storageStatePath} (cookies not logged).`);
  } finally {
    await browser.close().catch(() => undefined);
  }
}
