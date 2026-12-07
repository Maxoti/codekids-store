// Shared checkout helpers. No 'use client' here, so the same phone/email rules
// can be reused by server code too.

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

// The API lives on cPanel, e.g. https://codekids-api.revisionvault.co.ke
// Set NEXT_PUBLIC_API_URL in Vercel (Production) and redeploy after changing it.
// It must be written exactly like this so Next.js can put the value into the browser code.
const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/+$/, '');

const GENERIC_ERROR = 'Could not start the payment. Please try again.';

function apiUrl(path: string): string {
  if (!API_BASE) {
    throw new Error('The shop is not connected to its payment server yet.');
  }
  return `${API_BASE}${path}`;
}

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
 * Starts the payment. Only slugs are sent: the server looks the prices up
 * itself, because a price sent from the browser can be edited by the buyer.
 */
export async function startCheckout(body: {
  phone: string;
  email: string;
  slugs: string[];
}): Promise<{ orderId: string }> {
  const url = apiUrl('/api/checkout');

  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    // Network down, blocked by CORS, or the server is unreachable.
    throw new Error('Could not reach the payment server. Check your internet and try again.');
  }

  const data = (await res.json().catch(() => ({}))) as {
    orderId?: string;
    message?: string;
    error?: string;
  };

  if (!res.ok || !data.orderId) {
    throw new Error(data.message || data.error || GENERIC_ERROR);
  }
  return { orderId: data.orderId };
}

export async function fetchOrder(orderId: string): Promise<OrderResponse> {
  const res = await fetch(apiUrl(`/api/orders/${encodeURIComponent(orderId)}`), {
    cache: 'no-store',
  });
  if (!res.ok) throw new Error('Status check failed');
  return (await res.json()) as OrderResponse;
}