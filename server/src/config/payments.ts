// Payment architecture.
// Cash on Delivery is always available. Every other method needs a provider class that implements
// PaymentProvider AND is registered below AND has its credentials configured. Until then the method is
// NOT offered at checkout and the API rejects it. (bKash/Nagad providers are intentionally not registered yet.)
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

export function availablePaymentMethods(): { key: PaymentMethodKey; label: string }[] {
  const list: { key: PaymentMethodKey; label: string }[] = [{ key: 'COD', label: 'Cash on Delivery' }];
  for (const p of registry.values()) if (p.isConfigured()) list.push({ key: p.key, label: p.label });
  return list;
}

export const isPaymentMethodAvailable = (key: PaymentMethodKey) => availablePaymentMethods().some((m) => m.key === key);
