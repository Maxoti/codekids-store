// Browser-side client for /api/admin/*. The access key (ADMIN_TOKEN) lives in sessionStorage,
// so it is forgotten when the tab closes.

export interface AdminBook {
  slug: string;
  title: string;
  description: string;
  categorySlug: string | null;
  categoryName: string | null;
  ageRange: string;
  ageLabel: string;
  priceKes: number;
  chapters: number;
  status: 'draft' | 'published';
  hasCover: boolean;
  coverUrl: string | null;
  pdfUploaded: boolean | null; // null = storage could not be checked
  pdfSize: number | null;
  orderCount: number;
}

export interface AgeOption {
  value: string;
  label: string;
}

export interface Category {
  slug: string;
  name: string;
  bookCount: number;
}

export interface BookInput {
  title: string;
  description: string;
  categorySlug: string;
  ageRange: string;
  priceKes: number;
  chapters: number;
}

export class AdminError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/+$/, '');
const KEY_NAME = 'codekids_admin_key';

export const MAX_PDF_BYTES = 200 * 1024 * 1024;
export const MAX_COVER_BYTES = 2 * 1024 * 1024;
const COVER_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

export function getKey(): string {
  try {
    return sessionStorage.getItem(KEY_NAME) ?? '';
  } catch {
    return '';
  }
}
export function setKey(key: string): void {
  try {
    sessionStorage.setItem(KEY_NAME, key);
  } catch {
    /* storage blocked: the login simply will not persist */
  }
}
export function clearKey(): void {
  try {
    sessionStorage.removeItem(KEY_NAME);
  } catch {
    /* ignore */
  }
}

async function call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  if (!API_BASE) throw new AdminError(0, 'NEXT_PUBLIC_API_URL is not set in this deployment.');
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/admin${path}`, {
      method: init.method ?? 'GET',
      headers: {
        Authorization: `Bearer ${getKey()}`,
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      cache: 'no-store',
    });
  } catch {
    throw new AdminError(0, 'Could not reach the server. Check your internet, and that the API allows this site (CORS).');
  }
  const data = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
  if (!res.ok) {
    if (res.status === 401 && path !== '/session') window.dispatchEvent(new Event('admin-unauthorized'));
    throw new AdminError(res.status, data.message || data.error || `Request failed (${res.status}).`);
  }
  return data as T;
}

// --- session, books, categories -------------------------------------------------

export const checkSession = () => call<{ ok: true }>('/session');

export const listBooks = () => call<{ books: AdminBook[]; ageRanges: AgeOption[] }>('/books');
export const createBook = (input: BookInput) => call<AdminBook>('/books', { method: 'POST', body: input });
export const updateBook = (slug: string, patch: Partial<BookInput> & { status?: 'draft' | 'published' }) =>
  call<AdminBook>(`/books/${slug}`, { method: 'PATCH', body: patch });
export const deleteBook = (slug: string) => call<{ ok: true }>(`/books/${slug}`, { method: 'DELETE' });
export const pdfLink = (slug: string) => call<{ url: string }>(`/books/${slug}/pdf-link`);

export const listCategories = () => call<{ categories: Category[] }>('/categories');
export const createCategory = (name: string) => call<Category>('/categories', { method: 'POST', body: { name } });
export const renameCategory = (slug: string, name: string) =>
  call<{ slug: string; name: string }>(`/categories/${slug}`, { method: 'PATCH', body: { name } });
export const deleteCategory = (slug: string) => call<{ ok: true }>(`/categories/${slug}`, { method: 'DELETE' });

// --- file uploads ---------------------------------------------------------------

/** Returns a message if the file is not acceptable, else null. Mirrors the server's limits. */
export function checkFile(kind: 'pdf' | 'cover', file: File): string | null {
  if (kind === 'pdf') {
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) return 'The book must be a PDF file.';
    if (file.size > MAX_PDF_BYTES) return 'The PDF must be 200 MB or smaller.';
    return null;
  }
  if (!COVER_TYPES.includes(file.type)) return 'The cover must be a PNG, JPG or WEBP image.';
  if (file.size > MAX_COVER_BYTES) return 'The cover must be 2 MB or smaller.';
  return null;
}

function put(url: string, headers: Record<string, string>, file: File, onProgress?: (fraction: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(e.loaded / e.total);
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new AdminError(xhr.status, `The storage service refused the upload (${xhr.status}).`));
    xhr.onerror = () =>
      reject(new AdminError(0, 'The upload was blocked. Check that the bucket CORS rule allows PUT from this site.'));
    xhr.send(file);
  });
}

/** Ask for a signed link, send the file straight to storage, then tell the server to verify it. */
export async function uploadFile(
  slug: string,
  kind: 'pdf' | 'cover',
  file: File,
  onProgress?: (fraction: number) => void,
): Promise<AdminBook> {
  const contentType = kind === 'pdf' ? 'application/pdf' : file.type;
  const grant = await call<{ url: string; key: string; headers: Record<string, string> }>(`/books/${slug}/uploads`, {
    method: 'POST',
    body: { kind, size: file.size, contentType },
  });
  await put(grant.url, grant.headers, file, onProgress);
  return call<AdminBook>(`/books/${slug}/files`, { method: 'POST', body: { kind, key: grant.key } });
}

export function formatBytes(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}