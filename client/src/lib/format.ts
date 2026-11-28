/** Formats an amount string from the API as Taka with lakh grouping: "1250.00" -> ৳1,250. Display only. */
export function formatBDT(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '';
  const s = String(value);
  const neg = s.startsWith('-');
  const [intPart, frac = ''] = s.replace('-', '').split('.');
  const head = intPart.replace(/^0+(?=\d)/, '') || '0';
  const grouped = head.length > 3 ? head.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + head.slice(-3) : head;
  const decimals = frac.replace(/0+$/, '');
  return `${neg ? '-' : ''}৳${grouped}${decimals ? '.' + decimals.padEnd(2, '0').slice(0, 2) : ''}`;
}

export const STATUS_LABELS: Record<string, string> = {
  PENDING: 'Order placed',
  CONFIRMED: 'Confirmed',
  PROCESSING: 'Processing',
  SHIPPED: 'Shipped',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
  RETURNED: 'Returned',
};

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka' });
