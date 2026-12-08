// The server's own price list. Prices and file locations are read from the database
// (managed in the admin panel), never from the browser, so a visitor cannot change what they pay.
//
// Until the catalog tables exist (sql/schema.sql not run yet) it falls back to the old
// src/data/catalog.json, so a half-finished upgrade never stops sales.
import raw from './data/catalog.json';
import { query } from './db';
import type { CatalogBook } from './types';

const fileCatalog = new Map<string, CatalogBook>();

for (const book of raw as CatalogBook[]) {
  if (!book.slug || !book.title || !Number.isInteger(book.priceKes) || book.priceKes <= 0) {
    throw new Error(`Invalid catalog entry: ${JSON.stringify(book)}`);
  }
  if (!book.privateStorageKey) {
    throw new Error(`Catalog entry "${book.slug}" has no privateStorageKey`);
  }
  if (fileCatalog.has(book.slug)) {
    throw new Error(`Duplicate catalog slug: ${book.slug}`);
  }
  fileCatalog.set(book.slug, book);
}

interface CatalogRow {
  slug: string;
  title: string;
  price_kes: number;
  pdf_key: string;
}

function isMissingTable(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: string }).code === '42P01';
}

function toCatalogBook(row: CatalogRow): CatalogBook {
  return {
    slug: row.slug,
    title: row.title,
    priceKes: row.price_kes,
    privateStorageKey: row.pdf_key,
  };
}

function inOrder(slugs: string[], found: Map<string, CatalogBook>): CatalogBook[] | null {
  const books: CatalogBook[] = [];
  for (const slug of slugs) {
    const book = found.get(slug);
    if (!book) return null;
    books.push(book);
  }
  return books;
}

/** The books a buyer may purchase (published, with a PDF), or null if any slug is not for sale. */
export async function getBooks(slugs: string[]): Promise<CatalogBook[] | null> {
  try {
    const result = await query<CatalogRow>(
      `SELECT slug, title, price_kes, pdf_key FROM books
       WHERE status = 'published' AND pdf_key IS NOT NULL AND slug = ANY($1::text[])`,
      [slugs],
    );
    const found = new Map(result.rows.map((row) => [row.slug, toCatalogBook(row)]));
    return inOrder(slugs, found);
  } catch (err) {
    if (!isMissingTable(err)) throw err;
    return inOrder(slugs, fileCatalog);
  }
}

/** The file location for a book a buyer already paid for. Works even if the book is unpublished. */
export async function getBook(slug: string): Promise<CatalogBook | null> {
  try {
    const result = await query<CatalogRow>(
      'SELECT slug, title, price_kes, pdf_key FROM books WHERE slug = $1 AND pdf_key IS NOT NULL',
      [slug],
    );
    const row = result.rows[0];
    if (row) return toCatalogBook(row);
    return fileCatalog.get(slug) ?? null;
  } catch (err) {
    if (!isMissingTable(err)) throw err;
    return fileCatalog.get(slug) ?? null;
  }
}
