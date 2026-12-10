'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Download,
  Eye,
  Headphones,
  Home,
  Loader2,
  Mail,
  Phone,
  Search,
  ShieldCheck,
  ShoppingCart,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import {
  fetchOrder,
  formatKes,
  isValidEmail,
  normalizeKenyanPhone,
  startCheckout,
} from '@/lib/checkout';
import type { DownloadLink } from '@/lib/checkout';
import { Book3DCover } from './Book3DCover';
import { StarRating } from './StarRating';

// ---------------------------------------------------------------------------
// Types and constants
// ---------------------------------------------------------------------------

/** Only the fields a visitor may see. app/page.tsx picks these one by one. */
export interface PublicBook {
  slug: string;
  title: string;
  subtitle: string;
  ageBadge: string;
  priceKes: number;
  rating?: number;
  reviewCount?: number;
  chapterCount: number;
  coverPath: string | null;        // was: coverPath: string;
  themeGradient?: string | null;   // new line
  samplePath?: string;             // was: samplePath: string;
}

type Checkout =
  | { phase: 'idle'; error?: string }
  | { phase: 'sending' }
  | { phase: 'pending'; orderId: string; phone: string }
  | { phase: 'paid'; downloads: DownloadLink[] }
  | { phase: 'failed'; message: string };

// "id" must match the ageBadge text written into catalog.json exactly.
const AGE_FILTERS = [
  { id: 'all', label: 'All Books', sub: 'Complete Series' },
  { id: 'Ages 6–8', label: 'Ages 6–8', sub: 'Logic & Scratch' },
  { id: 'Ages 8–10', label: 'Ages 8–10', sub: 'Python Basics' },
  { id: 'Ages 10–13', label: 'Ages 10–13', sub: 'Web Design' },
  { id: 'Ages 9–13', label: 'Ages 9–13', sub: 'Game Dev' },
];

const POLL_EVERY_MS = 3000;
const POLL_MAX_TRIES = 40; // about two minutes

const FIELD_CLASS =
  'w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500';

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function Storefront({ books }: { books: PublicBook[] }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFilter, setSelectedFilter] = useState('all');
  const [cart, setCart] = useState<PublicBook[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [checkout, setCheckout] = useState<Checkout>({ phase: 'idle' });

  const drawerRef = useRef<HTMLElement>(null);

  // While a payment is in flight the cart must not change under the buyer.
  const locked = checkout.phase === 'sending' || checkout.phase === 'pending';
  const totalKes = cart.reduce((sum, item) => sum + item.priceKes, 0);
  const allBooksTotal = books.reduce((sum, item) => sum + item.priceKes, 0);

  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return books.filter((book) => {
      const matchesFilter = selectedFilter === 'all' || book.ageBadge === selectedFilter;
      const matchesSearch =
        !q || book.title.toLowerCase().includes(q) || book.subtitle.toLowerCase().includes(q);
      return matchesFilter && matchesSearch;
    });
  }, [books, selectedFilter, searchQuery]);

  const addToCart = (book: PublicBook) => {
    if (!locked) {
      setCart((prev) => (prev.some((i) => i.slug === book.slug) ? prev : [...prev, book]));
      setCheckout({ phase: 'idle' });
    }
    setIsCartOpen(true);
  };

  const addAllToCart = () => {
    if (!locked) {
      setCart(books);
      setCheckout({ phase: 'idle' });
    }
    setIsCartOpen(true);
  };

  const removeFromCart = (slug: string) => {
    if (locked) return;
    setCart((prev) => prev.filter((item) => item.slug !== slug));
  };

  const closeCart = useCallback(() => {
    setIsCartOpen(false);
    // After a finished purchase, closing starts fresh.
    if (checkout.phase === 'paid') {
      setCart([]);
      setCheckout({ phase: 'idle' });
    }
  }, [checkout.phase]);

  // Drawer: Escape closes it, the page behind it does not scroll, focus moves in.
  useEffect(() => {
    if (!isCartOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeCart();
    };
    document.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    drawerRef.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [isCartOpen, closeCart]);

  // Wait for the M-Pesa result by asking the server every few seconds.
  useEffect(() => {
    if (checkout.phase !== 'pending') return;
    const { orderId } = checkout;
    let cancelled = false;
    let tries = 0;

    const giveUp = () =>
      setCheckout({
        phase: 'failed',
        message:
          'We have not received your M-Pesa confirmation. If you were charged, contact us with your phone number and we will send your download.',
      });

    const timer = window.setInterval(async () => {
      tries += 1;
      try {
        const order = await fetchOrder(orderId);
        if (cancelled) return;
        if (order.status === 'paid') {
          window.clearInterval(timer);
          setCheckout({ phase: 'paid', downloads: order.downloads ?? [] });
          return;
        }
        if (order.status === 'failed') {
          window.clearInterval(timer);
          setCheckout({
            phase: 'failed',
            message: order.message || 'The payment was cancelled or did not go through.',
          });
          return;
        }
      } catch {
        // A single failed check is fine; the next tick tries again.
      }
      if (!cancelled && tries >= POLL_MAX_TRIES) {
        window.clearInterval(timer);
        giveUp();
      }
    }, POLL_EVERY_MS);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [checkout]);

  async function handleCheckoutSubmit(e: FormEvent) {
    e.preventDefault();
    if (cart.length === 0 || locked) return;

    const normalizedPhone = normalizeKenyanPhone(phone);
    if (!normalizedPhone) {
      setCheckout({ phase: 'idle', error: 'Enter a valid Safaricom number, like 0712 345 678.' });
      return;
    }
    if (!isValidEmail(email)) {
      setCheckout({ phase: 'idle', error: 'Enter a valid email address for the backup link.' });
      return;
    }

    setCheckout({ phase: 'sending' });
    try {
      const { orderId } = await startCheckout({
        phone: normalizedPhone,
        email: email.trim(),
        slugs: cart.map((b) => b.slug),
      });
      setCheckout({ phase: 'pending', orderId, phone: normalizedPhone });
    } catch (err) {
      setCheckout({
        phase: 'failed',
        message: err instanceof Error ? err.message : 'Something went wrong. Please try again.',
      });
    }
  }

  const searchInput = (extraClass: string) => (
    <div className={`relative ${extraClass}`}>
      <Search
        className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
        aria-hidden="true"
      />
      <input
        type="search"
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
        placeholder="Search for coding books..."
        aria-label="Search books"
        className="w-full pl-10 pr-4 py-2 rounded-full bg-slate-100 border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition"
      />
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col font-sans">
      {/* 1. Sticky header */}
      <header className="sticky top-0 z-40 bg-white border-b border-slate-200 shadow-sm">
        <div className="w-full px-4 sm:px-6 lg:px-10 h-16 flex items-center justify-between gap-4">
          <a href="#top" className="flex items-center gap-2.5 shrink-0">
            <div className="w-10 h-10 rounded-xl bg-amber-400 border-2 border-slate-900 flex items-center justify-center shadow-[0_3px_0_#0F172A]">
              <BookOpen className="w-5 h-5 text-slate-900" aria-hidden="true" />
            </div>
            <div>
              <span className="font-black text-xl tracking-tight text-slate-900 block leading-none">
                CodeKids <span className="text-blue-600">Store</span>
              </span>
              <span className="text-[11px] font-semibold text-slate-500">
                Read • Learn • Code • Grow
              </span>
            </div>
          </a>

          {searchInput('hidden md:block flex-1 max-w-md')}

          <nav className="flex items-center gap-3 sm:gap-5 text-sm font-bold text-slate-700">
            <a
              href="#catalog"
              className="hidden sm:inline-flex items-center gap-1.5 bg-blue-600 text-white px-4 py-1.5 rounded-full shadow-sm hover:bg-blue-700 transition"
            >
              <Home className="w-3.5 h-3.5" aria-hidden="true" /> Home
            </a>
            <a href="#catalog" className="hidden lg:inline hover:text-blue-600">
              Books
            </a>
            <a href="#why-us" className="hidden lg:inline hover:text-blue-600">
              About
            </a>

            <button
              type="button"
              onClick={() => setIsCartOpen(true)}
              className="relative p-2 rounded-full hover:bg-slate-100 transition"
              aria-label={`Open cart, ${cart.length} ${cart.length === 1 ? 'book' : 'books'}`}
            >
              <ShoppingCart className="w-5 h-5 text-slate-800" aria-hidden="true" />
              {cart.length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 bg-red-500 text-white text-[10px] font-black w-5 h-5 rounded-full flex items-center justify-center border-2 border-white">
                  {cart.length}
                </span>
              )}
            </button>
          </nav>
        </div>
      </header>

      <main id="top">
        {/* 2. Hero */}
        <section className="relative overflow-hidden bg-linear-to-r from-blue-700 via-blue-600 to-sky-500 text-white">
          <div className="w-full px-4 sm:px-6 lg:px-10 py-10 lg:py-14 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-5 space-y-5 z-10">
              <span className="inline-block bg-blue-900/50 border border-sky-300/30 text-sky-100 text-xs font-extrabold uppercase tracking-wider px-3.5 py-1.5 rounded-full">
                No Laptop Required • Phone, Tablet &amp; PC Ready
              </span>
              <h1 className="text-4xl sm:text-5xl font-black leading-[1.08] tracking-tight drop-shadow-sm">
                Fun Coding Books for Curious Kids
              </h1>
              <p className="text-sky-100 text-base sm:text-lg font-medium max-w-md">
                Spark creativity, build real games, and explore the amazing world of coding &amp; AI
                in simple terms!
              </p>
              <a
                href="#catalog"
                className="inline-flex items-center gap-2 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black px-6 py-3 rounded-xl border-2 border-slate-900 shadow-[0_4px_0_#0F172A] active:translate-y-0.5 transition"
              >
                <ShoppingCart className="w-4 h-4" aria-hidden="true" /> Browse Books →
              </a>
            </div>

            <div
              className="lg:col-span-4 flex flex-col items-center justify-center space-y-2.5 z-10"
              aria-hidden="true"
            >
              <div className="w-64 sm:w-72 max-w-full bg-indigo-600 border-2 border-slate-900 rounded-xl px-4 py-2.5 font-black text-sm shadow-[0_4px_0_#0F172A] -rotate-2">
                Scratch Coding for Kids
              </div>
              <div className="w-64 sm:w-72 max-w-full bg-emerald-500 border-2 border-slate-900 rounded-xl px-4 py-2.5 font-black text-sm shadow-[0_4px_0_#0F172A] rotate-1">
                Python &amp; AI for Kids
              </div>
              <div className="w-64 sm:w-72 max-w-full bg-orange-500 border-2 border-slate-900 rounded-xl px-4 py-2.5 font-black text-sm shadow-[0_4px_0_#0F172A] -rotate-1">
                Web Design for Kids
              </div>
              <div className="w-64 sm:w-80 max-w-full bg-blue-800 border-2 border-slate-900 rounded-xl px-4 py-2.5 font-black text-sm shadow-[0_4px_0_#0F172A] rotate-1">
                Build Cool Games
              </div>
            </div>

            <div className="lg:col-span-3 flex flex-col items-center lg:items-end text-center lg:text-right z-10">
              <div className="bg-white/15 backdrop-blur-sm border-2 border-white/30 rounded-3xl p-6 rotate-2 shadow-xl">
                <span className="inline-block bg-amber-400 text-slate-950 font-black text-xs px-3 py-1 rounded-full mb-2">
                  &lt;/&gt; JUNIOR CODERS
                </span>
                <p className="text-3xl font-black leading-tight text-amber-300 drop-shadow">
                  Learn
                  <br />
                  Code
                  <br />
                  Dream Big!
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Age filters */}
        <section
          className="w-full px-4 sm:px-6 lg:px-10 -mt-6 relative z-20"
          aria-label="Filter by age"
        >
          <div className="bg-white rounded-2xl shadow-md border border-slate-200 p-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            {AGE_FILTERS.map((filter) => {
              const active = selectedFilter === filter.id;
              return (
                <button
                  key={filter.id}
                  type="button"
                  onClick={() => setSelectedFilter(filter.id)}
                  aria-pressed={active}
                  className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-left border transition ${
                    active
                      ? 'bg-blue-600 text-white border-blue-700 shadow-sm'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
                  }`}
                >
                  <span>
                    <span className="block font-extrabold text-sm leading-tight">
                      {filter.label}
                    </span>
                    <span
                      className={`block text-xs ${active ? 'text-blue-100' : 'text-slate-500'}`}
                    >
                      {filter.sub}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 4. Catalog + sidebar */}
        <section
          id="catalog"
          className="w-full px-4 sm:px-6 lg:px-10 py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 scroll-mt-20"
        >
          <div className="lg:col-span-9">
            {searchInput('md:hidden mb-5')}

            <div className="flex items-center justify-between mb-5">
              <h2 className="text-2xl font-black text-slate-900">Featured eBooks</h2>
              <button
                type="button"
                onClick={() => {
                  setSelectedFilter('all');
                  setSearchQuery('');
                }}
                className="text-sm font-bold text-blue-600 hover:underline"
              >
                View All Books →
              </button>
            </div>

            {filteredBooks.length === 0 ? (
              <p className="rounded-2xl bg-white border border-slate-200 p-8 text-center text-slate-500">
                No books match your search. Try another word or choose &ldquo;All Books&rdquo;.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-5">
                {filteredBooks.map((book) => (
                  <BookCard
                    key={book.slug}
                    book={book}
                    inCart={cart.some((i) => i.slug === book.slug)}
                    onAdd={addToCart}
                  />
                ))}
              </div>
            )}
          </div>

          <aside id="why-us" className="lg:col-span-3 scroll-mt-20">
            <div className="lg:sticky lg:top-24 space-y-4">
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
                <h3 className="text-lg font-black text-slate-900 mb-3">Why Parents Love Us</h3>
                <ul className="space-y-2.5 text-sm text-slate-700">
                  {[
                    'Simple step-by-step chapters kids can follow',
                    'Runs in a web browser, nothing to install',
                    'Instant PDF download after payment',
                    'Setup help whenever you need it',
                  ].map((point) => (
                    <li key={point} className="flex items-start gap-2">
                      <CheckCircle2
                        className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {books.length > 1 && (
                <div className="bg-amber-50 rounded-2xl border-2 border-amber-300 p-5">
                  <h3 className="font-black text-slate-900">Complete {books.length}-Book Bundle</h3>
                  <p className="text-sm text-slate-600 mt-1">
                    Get all {books.length} coding workbooks together in one instant download!
                  </p>
                  <p className="mt-2 text-lg font-black text-slate-900">
                    {formatKes(allBooksTotal)}
                  </p>
                  <button
                    type="button"
                    onClick={addAllToCart}
                    className="mt-3 w-full bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-xs py-2.5 rounded-lg transition"
                  >
                    Add All {books.length} Books to Cart
                  </button>
                </div>
              )}
            </div>
          </aside>
        </section>

        {/* 5. Trust bar */}
        <section className="bg-white border-t border-slate-200">
          <div className="w-full px-4 sm:px-6 lg:px-10 py-6 grid grid-cols-2 lg:grid-cols-4 gap-5">
            <TrustItem Icon={ShieldCheck} title="Secure Payments" text="M-Pesa STK Push" />
            <TrustItem Icon={Zap} title="Fast Digital Delivery" text="Instant PDF Download" />
            <TrustItem Icon={Headphones} title="24/7 Parent Support" text="Setup Help Anytime" />
            <div className="flex items-center gap-3 col-span-2 lg:col-span-1 justify-center lg:justify-end">
              <Trophy className="w-7 h-7 text-amber-500" aria-hidden="true" />
              <p className="font-black text-slate-900">Code Today. Create Tomorrow!</p>
            </div>
          </div>
        </section>
      </main>

      {/* 6. Cart drawer with M-Pesa checkout */}
      {isCartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <button
            type="button"
            aria-label="Close cart"
            onClick={closeCart}
            className="absolute inset-0 bg-slate-900/50 cursor-default"
          />

          <aside
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="cart-title"
            tabIndex={-1}
            className="relative w-full max-w-md bg-white h-full flex flex-col shadow-2xl focus:outline-none"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h2 id="cart-title" className="text-lg font-black text-slate-900">
                Your Coding Cart ({cart.length})
              </h2>
              <button
                type="button"
                onClick={closeCart}
                className="p-1.5 rounded-lg hover:bg-slate-100"
                aria-label="Close cart"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4">
              {cart.length === 0 ? (
                <p className="text-sm text-slate-500">
                  Your cart is empty. Click &ldquo;Add to Cart&rdquo; on any book to start!
                </p>
              ) : (
                <ul className="space-y-3">
                  {cart.map((item) => (
                    <li
                      key={item.slug}
                      className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 p-3"
                    >
                      <div>
                        <p className="font-bold text-sm text-slate-900">{item.title}</p>
                        <p className="text-xs text-slate-500">
                          {formatKes(item.priceKes)} • PDF Workbook
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeFromCart(item.slug)}
                        disabled={locked}
                        className="text-xs font-bold text-rose-600 hover:underline disabled:opacity-40 disabled:no-underline"
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {cart.length > 0 && (
              <div className="border-t border-slate-200 px-5 py-4 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-700">Total:</span>
                  <span className="text-xl font-black text-slate-900">{formatKes(totalKes)}</span>
                </div>

                <div aria-live="polite">
                  {(checkout.phase === 'idle' || checkout.phase === 'sending') && (
                    <form onSubmit={handleCheckoutSubmit} className="space-y-3" noValidate>
                      <label className="block">
                        <span className="text-xs font-bold text-slate-700 mb-1 block">
                          M-Pesa Phone Number
                        </span>
                        <span className="relative block">
                          <Phone
                            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                            aria-hidden="true"
                          />
                          <input
                            type="tel"
                            inputMode="tel"
                            autoComplete="tel"
                            required
                            placeholder="0712 345 678"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            disabled={checkout.phase === 'sending'}
                            className={FIELD_CLASS}
                          />
                        </span>
                      </label>

                      <label className="block">
                        <span className="text-xs font-bold text-slate-700 mb-1 block">
                          Email Address (For Backup Download Link)
                        </span>
                        <span className="relative block">
                          <Mail
                            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                            aria-hidden="true"
                          />
                          <input
                            type="email"
                            autoComplete="email"
                            required
                            placeholder="parent@example.com"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            disabled={checkout.phase === 'sending'}
                            className={FIELD_CLASS}
                          />
                        </span>
                      </label>

                      {checkout.phase === 'idle' && checkout.error && (
                        <p className="text-sm text-rose-600" role="alert">
                          {checkout.error}
                        </p>
                      )}

                      <button
                        type="submit"
                        disabled={checkout.phase === 'sending'}
                        className="w-full inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-extrabold py-3 rounded-xl transition"
                      >
                        {checkout.phase === 'sending' ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                            Sending request…
                          </>
                        ) : (
                          <>Pay {formatKes(totalKes)} via M-Pesa</>
                        )}
                      </button>
                    </form>
                  )}

                  {checkout.phase === 'pending' && (
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-center">
                      <Loader2
                        className="w-6 h-6 text-emerald-600 animate-spin mx-auto mb-2"
                        aria-hidden="true"
                      />
                      <p className="font-black text-emerald-800">
                        M-Pesa prompt sent to {checkout.phone}!
                      </p>
                      <p className="text-sm text-emerald-700 mt-1">
                        Enter your M-Pesa PIN on your phone. This page updates by itself once the
                        payment is confirmed.
                      </p>
                    </div>
                  )}

                  {checkout.phase === 'paid' && (
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4">
                      <p className="flex items-center gap-2 font-black text-emerald-800">
                        <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                        Payment confirmed! Your eBooks are unlocked.
                      </p>
                      {checkout.downloads.length > 0 && (
                        <ul className="mt-3 space-y-2">
                          {checkout.downloads.map((d) => (
                            <li key={d.slug}>
                              <a
                                href={d.url}
                                download
                                className="flex items-center justify-between gap-2 rounded-lg bg-white border border-emerald-200 px-3 py-2 text-sm font-bold text-slate-900 hover:bg-emerald-100"
                              >
                                <span>{d.title}</span>
                                <Download className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                              </a>
                            </li>
                          ))}
                        </ul>
                      )}
                      <p className="text-xs text-emerald-700 mt-3">
                        A backup link has also been sent to {email}.
                      </p>
                      <button
                        type="button"
                        onClick={closeCart}
                        className="mt-3 w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 rounded-lg"
                      >
                        Done
                      </button>
                    </div>
                  )}

                  {checkout.phase === 'failed' && (
                    <div className="rounded-xl bg-rose-50 border border-rose-200 p-4" role="alert">
                      <p className="font-black text-rose-800">The payment did not complete</p>
                      <p className="text-sm text-rose-700 mt-1">{checkout.message}</p>
                      <button
                        type="button"
                        onClick={() => setCheckout({ phase: 'idle' })}
                        className="mt-3 w-full bg-white border border-rose-300 text-rose-700 font-bold py-2.5 rounded-lg hover:bg-rose-100"
                      >
                        Try again
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Small pieces
// ---------------------------------------------------------------------------

function BookCard({
  book,
  inCart,
  onAdd,
}: {
  book: PublicBook;
  inCart: boolean;
  onAdd: (book: PublicBook) => void;
}) {
  const hasRating =
    book.rating !== undefined && book.reviewCount !== undefined && book.reviewCount > 0;

  return (
    <article className="flex flex-col rounded-2xl bg-white border border-slate-200 shadow-sm hover:shadow-md transition p-4">
      <Book3DCover coverUrl={book.coverPath} title={book.title} ageBadge={book.ageBadge} gradient={book.themeGradient} />

      <div className="mt-4 flex-1">
        <h3 className="font-black text-slate-900 leading-snug">{book.title}</h3>
        {hasRating && (
          <div className="mt-1.5">
            <StarRating rating={book.rating!} reviewCount={book.reviewCount!} />
          </div>
        )}
        <p className="text-sm text-slate-600 mt-1">{book.subtitle}</p>
        <p className="text-xs text-slate-500 mt-2">{book.chapterCount} chapters • PDF workbook</p>
      </div>

      <p className="mt-3 text-xl font-black text-slate-900">{formatKes(book.priceKes)}</p>

     {book.samplePath && (
  <a
    href={book.samplePath}
    target="_blank"
    rel="noopener noreferrer"
    className="mt-3 inline-flex items-center justify-center gap-1.5 text-sm font-bold text-blue-600 hover:underline"
  >
    <Eye className="w-4 h-4" aria-hidden="true" /> Preview Free Sample
  </a>
)}

      <button
        type="button"
        onClick={() => onAdd(book)}
        disabled={inCart}
        className="mt-4 w-full inline-flex items-center justify-center gap-2 bg-amber-400 hover:bg-amber-300 disabled:bg-slate-200 disabled:border-slate-300 disabled:shadow-none disabled:text-slate-500 text-slate-950 font-extrabold text-sm py-2.5 px-4 rounded-xl border-2 border-slate-900 shadow-[0_3px_0_#0F172A] active:translate-y-0.5 transition"
      >
        {inCart ? (
          <>
            <CheckCircle2 className="w-4 h-4" aria-hidden="true" /> In Your Cart
          </>
        ) : (
          <>
            <ShoppingCart className="w-4 h-4" aria-hidden="true" /> Add to Cart
          </>
        )}
      </button>
    </article>
  );
}

function TrustItem({
  Icon,
  title,
  text,
}: {
  Icon: typeof ShieldCheck;
  title: string;
  text: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <Icon className="w-7 h-7 text-blue-600 shrink-0" aria-hidden="true" />
      <div>
        <p className="font-black text-sm text-slate-900">{title}</p>
        <p className="text-xs text-slate-500">{text}</p>
      </div>
    </div>
  );
}