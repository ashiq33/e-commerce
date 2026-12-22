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

/**
 * Authenticates with the live Lavish Things backend using admin credentials
 * from local `.env` (never committed or logged) and submits discovered
 * Pinduoduo products into POST /api/admin/sourcing/run in Review Mode.
 */
export async function submitBatchToBackend(opts: {
  apiBaseUrl: string;
  adminEmail: string;
  adminPassword: string;
  products: DiscoveredProduct[];
}): Promise<BackendSubmitResult> {
  const base = opts.apiBaseUrl.replace(/\/+$/, '');

  // 1. Authenticate to obtain session cookie (never logged)
  const loginRes = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      identifier: opts.adminEmail,
      password: opts.adminPassword,
    }),
  });

  if (!loginRes.ok) {
    throw new Error(`Backend login failed (HTTP ${loginRes.status}). Check ADMIN_EMAIL and ADMIN_PASSWORD in worker/.env.`);
  }

  const rawCookies = loginRes.headers.getSetCookie?.() ?? [];
  const cookieHeader = rawCookies.map((c) => c.split(';')[0]).join('; ');
  if (!cookieHeader) {
    throw new Error('Backend login succeeded but returned no session cookie.');
  }

  // 2. Submit products via the existing admin sourcing endpoint (Review Mode enforced server-side)
  const runRes = await fetch(`${base}/api/admin/sourcing/run`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: cookieHeader,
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
