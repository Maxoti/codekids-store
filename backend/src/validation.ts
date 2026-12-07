/** Accepts 07xx, 01xx, 7xx, 254..., +254... and returns 2547XXXXXXXX or null. */
export function normalizePhone(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const digits = input.replace(/[\s\-()]/g, '').replace(/^\+/, '');

  if (/^0[17]\d{8}$/.test(digits)) return `254${digits.slice(1)}`;
  if (/^254[17]\d{8}$/.test(digits)) return digits;
  if (/^[17]\d{8}$/.test(digits)) return `254${digits}`;
  return null;
}

export function isValidEmail(input: unknown): input is string {
  if (typeof input !== 'string') return false;
  const email = input.trim();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

/** Returns a de-duplicated list of slugs, or null if the input is not a sensible list. */
export function parseSlugs(input: unknown): string[] | null {
  if (!Array.isArray(input) || input.length === 0 || input.length > 20) return null;
  if (!input.every((slug) => typeof slug === 'string' && /^[a-z0-9-]{1,80}$/.test(slug))) {
    return null;
  }
  return [...new Set(input as string[])];
}

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const DOWNLOAD_TOKEN_PATTERN = /^[a-f0-9]{48}$/;
