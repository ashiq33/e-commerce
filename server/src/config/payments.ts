import { isBkashApiConfigured } from '../services/bkash';

export type PaymentMethodKey = 'COD' | 'BKASH' | 'NAGAD' | 'ROCKET' | 'CARD' | 'BANK_TRANSFER' | 'ONLINE';

export interface PaymentAvailabilityOpts {
  hasBkashNumber?: boolean;
  hasNagadNumber?: boolean;
  hasRocketNumber?: boolean;
  hasCardEnabled?: boolean;
  hasBankDetails?: boolean;
}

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

export function availablePaymentMethods(opts?: PaymentAvailabilityOpts): { key: PaymentMethodKey; label: string }[] {
  const list: { key: PaymentMethodKey; label: string }[] = [{ key: 'COD', label: 'Cash on Delivery' }];

  if (isBkashApiConfigured() || opts?.hasBkashNumber || Boolean(process.env.BKASH_NUMBER)) {
    list.push({ key: 'BKASH', label: 'bKash' });
  }
  if (opts?.hasNagadNumber || Boolean(process.env.NAGAD_NUMBER)) {
    list.push({ key: 'NAGAD', label: 'Nagad' });
  }
  if (opts?.hasRocketNumber || Boolean(process.env.ROCKET_NUMBER)) {
    list.push({ key: 'ROCKET', label: 'Rocket' });
  }
  if (opts?.hasCardEnabled) {
    list.push({ key: 'CARD', label: 'Visa / Mastercard' });
  }
  if (opts?.hasBankDetails) {
    list.push({ key: 'BANK_TRANSFER', label: 'Bank Transfer' });
  }

  for (const p of registry.values()) {
    if (p.isConfigured() && !list.some((m) => m.key === p.key)) list.push({ key: p.key, label: p.label });
  }
  return list;
}

export const isPaymentMethodAvailable = (key: PaymentMethodKey, opts?: PaymentAvailabilityOpts) =>
  availablePaymentMethods(opts).some((m) => m.key === key);
