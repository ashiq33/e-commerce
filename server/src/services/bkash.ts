const BASE = (process.env.BKASH_BASE_URL || 'https://tokenized.pay.bka.sh/v1.2.0-beta').replace(/\/+$/, '');
const APP_KEY = process.env.BKASH_APP_KEY || '';
const APP_SECRET = process.env.BKASH_APP_SECRET || '';
const USERNAME = process.env.BKASH_USERNAME || '';
const PASSWORD = process.env.BKASH_PASSWORD || '';

export const isBkashApiConfigured = () => Boolean(APP_KEY && APP_SECRET && USERNAME && PASSWORD);

let cachedToken: { token: string; expiresAt: number } | null = null;

async function getToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now()) return cachedToken.token;
  const res = await fetch(`${BASE}/tokenized/checkout/token/grant`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      username: USERNAME,
      password: PASSWORD,
    },
    body: JSON.stringify({ app_key: APP_KEY, app_secret: APP_SECRET }),
  });
  const data = (await res.json()) as { id_token?: string; expires_in?: number; statusMessage?: string };
  if (!res.ok || !data.id_token) throw new Error(data.statusMessage || 'bKash token failed');
  cachedToken = { token: data.id_token, expiresAt: Date.now() + Math.max(60, (data.expires_in ?? 3600) - 120) * 1000 };
  return data.id_token;
}

export async function createBkashPayment(input: { orderNumber: string; amount: string; callbackURL: string; payerReference: string }) {
  const token = await getToken();
  const res = await fetch(`${BASE}/tokenized/checkout/create`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: token,
      'X-APP-Key': APP_KEY,
    },
    body: JSON.stringify({
      mode: '0011',
      payerReference: input.payerReference,
      callbackURL: input.callbackURL,
      amount: Number(input.amount).toFixed(2),
      currency: 'BDT',
      intent: 'sale',
      merchantInvoiceNumber: input.orderNumber,
    }),
  });
  const data = (await res.json()) as { paymentID?: string; bkashURL?: string; statusMessage?: string };
  if (!res.ok || !data.paymentID || !data.bkashURL) throw new Error(data.statusMessage || 'bKash payment creation failed');
  return { paymentID: data.paymentID, bkashURL: data.bkashURL };
}

export async function executeBkashPayment(paymentID: string) {
  const token = await getToken();
  const res = await fetch(`${BASE}/tokenized/checkout/execute`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: token,
      'X-APP-Key': APP_KEY,
    },
    body: JSON.stringify({ paymentID }),
  });
  const data = (await res.json()) as { trxID?: string; transactionStatus?: string; statusMessage?: string };
  const paid = res.ok && data.transactionStatus === 'Completed' && Boolean(data.trxID);
  return { paid, trxID: data.trxID || paymentID, statusMessage: data.statusMessage };
}
