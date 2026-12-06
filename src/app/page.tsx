import catalog from '@/data/catalog.json';
import Storefront from '@/components/Storefront';
import type { PublicBook } from '@/components/Storefront';

export const metadata = {
  title: 'CodeKids Hub | Fun coding books for curious kids',
  description:
    'Beginner coding workbooks for ages 6 to 13. Pay with M-Pesa and download instantly.',
};

// Pick the public fields one by one. catalog.json also holds private storage
// keys (privateStorageKey), and everything passed to a client component is sent
// to every visitor's browser. A cast such as `as BookItem[]` would NOT remove them.
const books: PublicBook[] = catalog.map((b) => ({
  slug: b.slug,
  title: b.title,
  subtitle: b.subtitle,
  ageBadge: b.ageBadge,
  priceKes: b.priceKes,
  chapterCount: b.chapterCount,
  coverPath: b.coverPath,
  samplePath: b.samplePath,
  rating: b.rating,
  reviewCount: b.reviewCount,
}));

export default function Page() {
  return <Storefront books={books} />;
}