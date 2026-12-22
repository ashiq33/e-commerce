import type { DiscoveredProduct } from './scraper';

export interface BackendSubmitResult {
  runId?: string;
  status?: string;
  discovered?: number;
  analyzed?: number;
  pendingReview?: number;
  uploaded?: number;
  duplicatesPrevented?: number;
  failed?: number;
  message?: string;
}

function mergeCookies(existing: string[], incoming: string[]): string[] {
  const map = new Map<string, string>();
  for (const raw of [...existing, ...incoming]) {
    const pair = raw.split(';')[0]?.trim();
    if (!pair) continue;
    const eq = pair.indexOf('=');
    if (eq > 0) map.set(pair.slice(0, eq), pair);
  }
  return [...map.values()];
}

/**
 * Fetches a CSRF token from GET /api/csrf, logs in via POST /api/auth/login,
 * and submits discovered Pinduoduo products into POST /api/admin/sourcing/run
 * in Review Mode. Never logs credentials, cookies, or tokens.
 */
export async function submitBatchToBackend(opts: {
  apiBaseUrl: string;
  adminEmail: string;
  adminPassword: string;
  products: DiscoveredProduct[];
}): Promise<BackendSubmitResult> {
  const base = opts.apiBaseUrl.replace(/\/+$/, '');

  // 1. Obtain CSRF cookie + token required by backend middleware
  const csrfRes = await fetch(`${base}/api/csrf`, { method: 'GET' });
  if (!csrfRes.ok) {
    throw new Error(`Failed to fetch CSRF token (HTTP ${csrfRes.status}).`);
  }
  let cookies = csrfRes.headers.getSetCookie?.() ?? [];
  const csrfBody = (await csrfRes.json()) as { csrfToken?: string };
  const csrfToken = csrfBody.csrfToken ?? '';
  if (!csrfToken) {
    throw new Error('CSRF endpoint returned no token.');
  }

  // 2. Authenticate with CSRF cookie + X-CSRF-Token header
  const loginRes = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: mergeCookies([], cookies).join('; '),
      'X-CSRF-Token': csrfToken,
      Origin: base,
    },
    body: JSON.stringify({
      identifier: opts.adminEmail,
      password: opts.adminPassword,
    }),
  });

  if (!loginRes.ok) {
    const errText = await loginRes.text().catch(() => '');
    throw new Error(
      `Backend login failed (HTTP ${loginRes.status}): ${errText.slice(0, 200)}. Check ADMIN_EMAIL and ADMIN_PASSWORD GitHub secrets.`
    );
  }

  cookies = mergeCookies(cookies, loginRes.headers.getSetCookie?.() ?? []);
  const cookieHeader = cookies.join('; ');
  if (!cookieHeader) {
    throw new Error('Backend login succeeded but returned no session cookie.');
  }

  // 3. Submit products via the existing admin sourcing endpoint (Review Mode enforced server-side)
  const runRes = await fetch(`${base}/api/admin/sourcing/run`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: cookieHeader,
      'X-CSRF-Token': csrfToken,
      Origin: base,
    },
    body: JSON.stringify({ products: opts.products }),
  });

  const text = await runRes.text();
  if (!runRes.ok) {
    throw new Error(`Submitting batch failed (HTTP ${runRes.status}): ${text.slice(0, 300)}`);
  }

  return JSON.parse(text) as BackendSubmitResult;
}
