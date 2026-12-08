import { Router } from 'express';
import { getBookRow, listPublishedBooks } from '../bookStore';
import type { BookRow } from '../bookStore';
import { ageLabel } from '../bookStore';
import { config } from '../config';
import { asyncHandler, errorBody } from '../http';
import { createSignedCoverUrl } from '../storage';

export const booksRouter = Router();

const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,79}$/;

/** Public address of a book's cover. It changes whenever the cover is replaced. */
export function coverUrlFor(book: BookRow): string | null {
  if (!book.cover_key) return null;
  return `${config.publicApiUrl}/api/books/${book.slug}/cover?v=${book.updated_at.getTime()}`;
}

function isMissingTable(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: string }).code === '42P01';
}

// GET /api/books  ->  { books: [...] }  (published books, in the shape the storefront cards use)
booksRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    let rows: BookRow[];
    try {
      rows = await listPublishedBooks();
    } catch (err) {
      if (isMissingTable(err)) {
        res.status(503).json(errorBody('The catalog is not set up yet.'));
        return;
      }
      throw err;
    }

    res.set('Cache-Control', 'public, max-age=30');
    res.json({
      books: rows.map((book) => ({
        slug: book.slug,
        title: book.title,
        subtitle: book.description,
        category: book.category_name,
        ageBadge: ageLabel(book.age_range),
        priceKes: book.price_kes,
        chapterCount: book.chapters,
        themeGradient: book.theme_gradient,
        accentColor: book.accent_color,
        coverUrl: coverUrlFor(book),
      })),
    });
  }),
);

// GET /api/books/:slug/cover  ->  302 to a short-lived link for the cover image
booksRouter.get(
  '/:slug/cover',
  asyncHandler(async (req, res) => {
    const slug = req.params.slug ?? '';
    const book = SLUG_PATTERN.test(slug) ? await getBookRow(slug) : null;
    if (!book || !book.cover_key) {
      res.status(404).type('text/plain').send('No cover.');
      return;
    }
    const url = await createSignedCoverUrl(book.cover_key);
    res.set('Cache-Control', 'public, max-age=300');
    res.redirect(302, url);
  }),
);
