import { Suspense } from 'react';
import Storefront from '@/components/Storefront';
import type { PublicBook } from '@/components/Storefront';

export const metadata = {
  title: 'CodeKids Store | Fun coding books for curious kids',
  description:
    'Beginner coding workbooks for ages 6 to 13. Pay with M-Pesa and download instantly.',
};

const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/+$/, '');

/** What GET /api/books returns for each published book (public fields only). */
interface ApiBook {
  slug: string;
  title: string;
  subtitle: string;
  ageBadge: string;
  priceKes: number;
  chapterCount: number;
  themeGradient: string | null;
  coverUrl: string | null;
}

// The admin panel does not manage these two things yet, so they are kept here by book address.
// A new book simply has no sample link and no stars until you add it below.
const SAMPLE_SLUGS = new Set([
  'scratch-coding-for-kids',
  'python-for-kids',
  'web-design-for-kids',
  'build-cool-games',
]);
const RATINGS: Record<string, { rating: number; reviewCount: number }> = {
  'scratch-coding-for-kids': { rating: 4.9, reviewCount: 128 },
};

async function loadBooks(): Promise<PublicBook[] | null> {
  if (!API_BASE) return null;
  try {
    const res = await fetch(`${API_BASE}/api/books`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { books?: ApiBook[] };
    if (!Array.isArray(data.books)) return null;

    return data.books.map((b) => ({
      slug: b.slug,
      title: b.title,
      subtitle: b.subtitle,
      ageBadge: b.ageBadge,
      priceKes: b.priceKes,
      chapterCount: b.chapterCount,
      coverPath: b.coverUrl,
      themeGradient: b.themeGradient,
      samplePath: SAMPLE_SLUGS.has(b.slug) ? `/books/${b.slug}/sample.pdf` : undefined,
      rating: RATINGS[b.slug]?.rating,
      reviewCount: RATINGS[b.slug]?.reviewCount,
    }));
  } catch {
    return null;
  }
}

// With Cache Components, anything fetched fresh on every visit has to sit inside <Suspense>.
// The page frame is sent at once and the book list streams in as soon as the API answers,
// so a change made in /admin shows up on the next refresh.
export default function Page() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen grid place-items-center bg-slate-50 p-6 text-center">
          <p className="text-slate-500">Loading books…</p>
        </main>
      }
    >
      <Books />
    </Suspense>
  );
}

async function Books() {
  const books = await loadBooks();

  if (!books) {
    return (
      <main className="min-h-screen grid place-items-center bg-slate-50 p-6 text-center">
        <div className="max-w-sm space-y-2">
          <h1 className="text-2xl font-black text-slate-900">CodeKids Store</h1>
          <p className="text-slate-600">
            We could not load the books just now. Please refresh the page in a moment.
          </p>
        </div>
      </main>
    );
  }

  return <Storefront books={books} />;
}