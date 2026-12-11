import { isBkashApiConfigured } from '../services/bkash';

export type PaymentMethodKey = 'COD' | 'BKASH' | 'NAGAD' | 'ONLINE';

export interface PaymentProvider {
  key: Exclude<PaymentMethodKey, 'COD'>;
  label: string;
  isConfigured(): boolean;
  initiate(order: { id: string; orderNumber: string; amount: string }): Promise<{ redirectUrl: string; providerRef: string }>;
  verify(payload: unknown): Promise<{ paid: boolean; providerRef: string }>;
}

const registry = new Map<PaymentMethodKey, PaymentProvider>();

export function registerPaymentProvider(provider: PaymentProvider) {
  registry.set(provider.key, provider);
}

export function availablePaymentMethods(opts?: { hasBkashNumber?: boolean }): { key: PaymentMethodKey; label: string }[] {
  const list: { key: PaymentMethodKey; label: string }[] = [{ key: 'COD', label: 'Cash on Delivery' }];
  if (isBkashApiConfigured() || opts?.hasBkashNumber || Boolean(process.env.BKASH_NUMBER)) {
    list.push({ key: 'BKASH', label: 'bKash' });
  }
  for (const p of registry.values()) {
    if (p.isConfigured() && !list.some((m) => m.key === p.key)) list.push({ key: p.key, label: p.label });
  }
  return list;
}

export const isPaymentMethodAvailable = (key: PaymentMethodKey, opts?: { hasBkashNumber?: boolean }) =>
  availablePaymentMethods(opts).some((m) => m.key === key);
