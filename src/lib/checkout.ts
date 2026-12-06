// Shared checkout helpers. No 'use client' here, so the same phone/email rules
// can be reused by the server route that receives the order.

export interface DownloadLink {
  slug: string;
  title: string;
  url: string;
}

export type OrderStatus = 'pending' | 'paid' | 'failed';

export interface OrderResponse {
  status: OrderStatus;
  message?: string;
  downloads?: DownloadLink[];
}

const CHECKOUT_URL = '/api/checkout';

/** 0712 345 678, +254712345678, 254712345678 or 712345678  ->  254712345678 (else null) */
export function normalizeKenyanPhone(input: string): string | null {
  const digits = input.replace(/[\s\-().]/g, '');
  const match = /^(?:\+?254|0)?([17]\d{8})$/.exec(digits);
  return match ? `254${match[1]}` : null;
}

export function isValidEmail(input: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.trim());
}

/** 1500 -> "KSh 1,500". Manual grouping so server and browser always print the same text. */
export function formatKes(amount: number): string {
  return `KSh ${Math.round(amount).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
}

/**
 * Starts the payment. Only slugs are sent: the server must look the prices up
 * itself, because a price sent from the browser can be edited by the buyer.
 */
export async function startCheckout(body: {
  phone: string;
  email: string;
  slugs: string[];
}): Promise<{ orderId: string }> {
  const res = await fetch(CHECKOUT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { orderId?: string; error?: string };
  if (!res.ok || !data.orderId) {
    throw new Error(data.error || 'Could not start the payment. Please try again.');
  }
  return { orderId: data.orderId };
}

export async function fetchOrder(orderId: string): Promise<OrderResponse> {
  const res = await fetch(`${CHECKOUT_URL}/${encodeURIComponent(orderId)}`, {
    cache: 'no-store',
  });
  if (!res.ok) throw new Error('Status check failed');
  return (await res.json()) as OrderResponse;
}