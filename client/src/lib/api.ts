export const API_BASE: string = (import.meta.env.VITE_API_URL as string | undefined) || '/api';

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string, public details?: unknown) {
    super(message);
  }
}

let csrfToken: string | null = null;
export async function getCsrf(force = false): Promise<string> {
  if (!csrfToken || force) {
    const res = await fetch(`${API_BASE}/csrf`, { credentials: 'include' });
    csrfToken = ((await res.json()) as { csrfToken: string }).csrfToken;
  }
  return csrfToken;
}

type Opts = { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown; query?: Record<string, string | number | boolean | undefined | null> };

export async function api<T>(path: string, opts: Opts = {}, retried = false): Promise<T> {
  const method = opts.method ?? 'GET';
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET') headers['X-CSRF-Token'] = await getCsrf();

  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
  const url = `${API_BASE}${path}${qs.toString() ? '?' + qs.toString() : ''}`;

  const res = await fetch(url, { method, headers, credentials: 'include', body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  const data = res.status === 204 ? null : await res.json().catch(() => null);

  if (!res.ok) {
    if (res.status === 403 && data?.error?.code === 'CSRF' && !retried) {
      await getCsrf(true);
      return api<T>(path, opts, true);
    }
    throw new ApiError(res.status, data?.error?.message ?? 'Something went wrong. Please try again.', data?.error?.code, data?.error?.details);
  }
  return data as T;
}

/** Turns an error (including field-level validation details) into one readable message. */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    const fields = (e.details as { fieldErrors?: Record<string, string[]> } | undefined)?.fieldErrors;
    const first = fields ? Object.values(fields).flat()[0] : undefined;
    return first ? `${e.message}: ${first}` : e.message;
  }
  return 'Something went wrong. Please try again.';
}

/** Uploads image files to Cloudinary through the API. Returns the stored URL + public id of each. */
export async function uploadImages(files: File[], folder = 'products'): Promise<{ url: string; publicId: string }[]> {
  const fd = new FormData();
  for (const f of files) fd.append('images', f);
  const send = async (token: string) => fetch(`${API_BASE}/admin/uploads?folder=${folder}`, { method: 'POST', credentials: 'include', headers: { 'X-CSRF-Token': token }, body: fd });
  let res = await send(await getCsrf());
  if (res.status === 403) res = await send(await getCsrf(true));
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error?.message ?? 'Upload failed', data?.error?.code);
  return data.images;
}

/** Downloads a file from the API (used for the orders CSV export). */
export async function downloadFile(path: string, query: Record<string, string | undefined>, filename: string) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v) qs.set(k, v);
  const res = await fetch(`${API_BASE}${path}?${qs}`, { credentials: 'include' });
  if (!res.ok) throw new ApiError(res.status, 'Download failed');
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}
