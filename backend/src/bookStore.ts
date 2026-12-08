// Everything that reads or writes the books and categories tables.
import { query } from './db';
import { HttpError } from './http';

export const AGE_RANGES = ['6-8', '8-10', '9-13', '10-13'] as const;
export type AgeRange = (typeof AGE_RANGES)[number];
export type BookStatus = 'draft' | 'published';

export function isAgeRange(value: unknown): value is AgeRange {
  return typeof value === 'string' && (AGE_RANGES as readonly string[]).includes(value);
}

/** "9-13" -> "Ages 9–13" (the text the storefront already shows on the cover badge). */
export function ageLabel(range: string): string {
  return `Ages ${range.replace('-', '–')}`;
}

// New books get one of these looks so their storefront cards are not all the same.
const PALETTE = [
  { gradient: 'linear-gradient(135deg, #1D4ED8 0%, #38BDF8 100%)', accent: '#FDE047' },
  { gradient: 'linear-gradient(135deg, #047857 0%, #34D399 100%)', accent: '#FEF08A' },
  { gradient: 'linear-gradient(135deg, #6D28D9 0%, #C084FC 100%)', accent: '#FDE047' },
  { gradient: 'linear-gradient(135deg, #BE123C 0%, #FB7185 100%)', accent: '#FEF9C3' },
  { gradient: 'linear-gradient(135deg, #EA580C 0%, #F59E0B 100%)', accent: '#FEF08A' },
  { gradient: 'linear-gradient(135deg, #0F766E 0%, #2DD4BF 100%)', accent: '#FDE68A' },
];

export interface BookRow {
  slug: string;
  title: string;
  description: string;
  category_slug: string | null;
  category_name: string | null;
  age_range: string;
  price_kes: number;
  chapters: number;
  cover_key: string | null;
  pdf_key: string | null;
  theme_gradient: string | null;
  accent_color: string | null;
  status: BookStatus;
  sort_order: number;
  created_at: Date;
  updated_at: Date;
  order_count: number;
}

export interface CategoryRow {
  slug: string;
  name: string;
  book_count: number;
}

const SELECT_BOOK = `
  SELECT b.*, c.name AS category_name,
         (SELECT count(*)::int FROM order_items oi WHERE oi.slug = b.slug) AS order_count
  FROM books b
  LEFT JOIN categories c ON c.slug = b.category_slug`;

function isUniqueViolation(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: string }).code === '23505';
}

export function slugify(text: string): string {
  const base = text
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
  return base || 'item';
}

// ---------------------------------------------------------------------------
// Books
// ---------------------------------------------------------------------------

export async function listBooks(): Promise<BookRow[]> {
  const result = await query<BookRow>(`${SELECT_BOOK} ORDER BY b.sort_order, b.created_at`);
  return result.rows;
}

export async function listPublishedBooks(): Promise<BookRow[]> {
  const result = await query<BookRow>(
    `${SELECT_BOOK} WHERE b.status = 'published' ORDER BY b.sort_order, b.created_at`,
  );
  return result.rows;
}

export async function getBookRow(slug: string): Promise<BookRow | null> {
  const result = await query<BookRow>(`${SELECT_BOOK} WHERE b.slug = $1`, [slug]);
  return result.rows[0] ?? null;
}

export async function createBook(input: {
  title: string;
  description: string;
  categorySlug: string;
  ageRange: AgeRange;
  priceKes: number;
  chapters: number;
}): Promise<BookRow> {
  const countResult = await query<{ n: number }>('SELECT count(*)::int AS n FROM books');
  const count = countResult.rows[0]?.n ?? 0;
  const look = PALETTE[count % PALETTE.length] ?? PALETTE[0];

  const base = slugify(input.title);
  for (let attempt = 1; attempt <= 30; attempt += 1) {
    const slug = attempt === 1 ? base : `${base}-${attempt}`;
    const inserted = await query(
      `INSERT INTO books (slug, title, description, category_slug, age_range, price_kes, chapters,
                          theme_gradient, accent_color, status, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'draft', $10)
       ON CONFLICT (slug) DO NOTHING`,
      [
        slug,
        input.title,
        input.description,
        input.categorySlug,
        input.ageRange,
        input.priceKes,
        input.chapters,
        look?.gradient ?? null,
        look?.accent ?? null,
        count + 1,
      ],
    );
    if ((inserted.rowCount ?? 0) > 0) {
      const row = await getBookRow(slug);
      if (row) return row;
    }
  }
  throw new HttpError(409, 'Could not make a unique address for this title. Try a different title.');
}

export interface BookPatch {
  title?: string;
  description?: string;
  categorySlug?: string;
  ageRange?: AgeRange;
  priceKes?: number;
  chapters?: number;
  status?: BookStatus;
}

export async function updateBook(slug: string, patch: BookPatch): Promise<BookRow | null> {
  const sets: string[] = [];
  const params: unknown[] = [slug];
  const add = (column: string, value: unknown): void => {
    params.push(value);
    sets.push(`${column} = $${params.length}`);
  };

  if (patch.title !== undefined) add('title', patch.title);
  if (patch.description !== undefined) add('description', patch.description);
  if (patch.categorySlug !== undefined) add('category_slug', patch.categorySlug);
  if (patch.ageRange !== undefined) add('age_range', patch.ageRange);
  if (patch.priceKes !== undefined) add('price_kes', patch.priceKes);
  if (patch.chapters !== undefined) add('chapters', patch.chapters);
  if (patch.status !== undefined) add('status', patch.status);
  if (sets.length === 0) return getBookRow(slug);

  const result = await query(
    `UPDATE books SET ${sets.join(', ')}, updated_at = now() WHERE slug = $1`,
    params,
  );
  if ((result.rowCount ?? 0) === 0) return null;
  return getBookRow(slug);
}

/** Points the book at a new file and returns the key it replaced. */
export async function replaceBookFile(
  slug: string,
  kind: 'cover' | 'pdf',
  key: string,
): Promise<string | null> {
  const column = kind === 'cover' ? 'cover_key' : 'pdf_key';
  const previous = await query<{ old_key: string | null }>(
    `SELECT ${column} AS old_key FROM books WHERE slug = $1`,
    [slug],
  );
  await query(`UPDATE books SET ${column} = $2, updated_at = now() WHERE slug = $1`, [slug, key]);
  return previous.rows[0]?.old_key ?? null;
}

export async function deleteBookRow(slug: string): Promise<void> {
  await query('DELETE FROM books WHERE slug = $1', [slug]);
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

export async function listCategories(): Promise<CategoryRow[]> {
  const result = await query<CategoryRow>(
    `SELECT c.slug, c.name, (SELECT count(*)::int FROM books b WHERE b.category_slug = c.slug) AS book_count
     FROM categories c ORDER BY c.name`,
  );
  return result.rows;
}

export async function categoryExists(slug: string): Promise<boolean> {
  const result = await query('SELECT 1 FROM categories WHERE slug = $1', [slug]);
  return (result.rowCount ?? 0) > 0;
}

export async function createCategory(name: string): Promise<CategoryRow> {
  const base = slugify(name);
  for (let attempt = 1; attempt <= 20; attempt += 1) {
    const slug = attempt === 1 ? base : `${base}-${attempt}`;
    try {
      const inserted = await query(
        'INSERT INTO categories (slug, name) VALUES ($1, $2) ON CONFLICT (slug) DO NOTHING',
        [slug, name],
      );
      if ((inserted.rowCount ?? 0) > 0) return { slug, name, book_count: 0 };
    } catch (err) {
      if (isUniqueViolation(err)) throw new HttpError(409, 'A category with that name already exists.');
      throw err;
    }
  }
  throw new HttpError(409, 'A category with that name already exists.');
}

export async function renameCategory(slug: string, name: string): Promise<boolean> {
  try {
    const result = await query('UPDATE categories SET name = $2 WHERE slug = $1', [slug, name]);
    return (result.rowCount ?? 0) > 0;
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, 'A category with that name already exists.');
    throw err;
  }
}

/** Deletes an empty category. Returns false when it does not exist. */
export async function deleteCategory(slug: string): Promise<boolean> {
  const used = await query<{ n: number }>(
    'SELECT count(*)::int AS n FROM books WHERE category_slug = $1',
    [slug],
  );
  if ((used.rows[0]?.n ?? 0) > 0) {
    throw new HttpError(409, 'Move the books in this category to another category first.');
  }
  const result = await query('DELETE FROM categories WHERE slug = $1', [slug]);
  return (result.rowCount ?? 0) > 0;
}
