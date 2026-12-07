// The server's own price list. Prices and file locations are read from here,
// never from the browser, so a visitor cannot change what they pay.
import raw from './data/catalog.json';
import type { CatalogBook } from './types';

const bySlug = new Map<string, CatalogBook>();

for (const book of raw as CatalogBook[]) {
  if (!book.slug || !book.title || !Number.isInteger(book.priceKes) || book.priceKes <= 0) {
    throw new Error(`Invalid catalog entry: ${JSON.stringify(book)}`);
  }
  if (!book.privateStorageKey) {
    throw new Error(`Catalog entry "${book.slug}" has no privateStorageKey`);
  }
  if (bySlug.has(book.slug)) {
    throw new Error(`Duplicate catalog slug: ${book.slug}`);
  }
  bySlug.set(book.slug, book);
}

/** Returns the books for the given slugs, or null if any slug is unknown. */
export function getBooks(slugs: string[]): CatalogBook[] | null {
  const found: CatalogBook[] = [];
  for (const slug of slugs) {
    const book = bySlug.get(slug);
    if (!book) return null;
    found.push(book);
  }
  return found;
}

export function getBook(slug: string): CatalogBook | null {
  return bySlug.get(slug) ?? null;
}
