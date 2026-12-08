'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { CloudUpload, FileText, Loader2, Search, Trash2 } from 'lucide-react';
import { getKey } from '@/lib/adminApi';

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

interface Category {
  id: string;
  name: string;
}

interface Book {
  id: string;
  title: string;
  author?: string;
  description?: string;
  price: number;
  categoryId?: string;
  categoryName?: string;
  coverUrl?: string;
  fileUrl?: string;
}

/* ------------------------------------------------------------------ */
/* API adapter                                                         */
/* Adjust the paths / field names here to match your backend. Nothing  */
/* below this block knows about URLs.                                  */
/* ------------------------------------------------------------------ */

const API = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/$/, '');

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { ...(init.headers ?? {}), Authorization: `Bearer ${getKey() ?? ''}` },
  });

  if (res.status === 401) window.dispatchEvent(new Event('admin-unauthorized'));

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      const m = body?.message ?? body?.error;
      if (Array.isArray(m)) message = m.join(', ');
      else if (typeof m === 'string') message = m;
    } catch {
      /* non-JSON error body */
    }
    throw new Error(message);
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

const booksApi = {
  list: () => request<Book[]>('/admin/books'),
  create: (data: FormData) => request<Book>('/admin/books', { method: 'POST', body: data }),
  remove: (id: string) => request<void>(`/admin/books/${id}`, { method: 'DELETE' }),
  categories: () => request<Category[]>('/admin/categories'),
};

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const money = new Intl.NumberFormat('en-KE', {
  style: 'currency',
  currency: 'KES',
  maximumFractionDigits: 0,
});

const inputClass =
  'w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';

/* ------------------------------------------------------------------ */
/* Component                                                           */
/* ------------------------------------------------------------------ */

export default function BooksPanel({ onGoCategories }: { onGoCategories: () => void }) {
  const [books, setBooks] = useState<Book[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Initial load. State is only set after the awaited calls resolve.
  useEffect(() => {
    let active = true;
    Promise.all([booksApi.list(), booksApi.categories()])
      .then(([b, c]) => {
        if (!active) return;
        setBooks(b);
        setCategories(c);
      })
      .catch((err: unknown) => {
        if (active) setLoadError(err instanceof Error ? err.message : 'Could not load books.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const refreshBooks = useCallback(async () => {
    try {
      setBooks(await booksApi.list());
      setLoadError('');
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not refresh books.');
    }
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return books;
    return books.filter((b) =>
      [b.title, b.author, b.categoryName].some((v) => v?.toLowerCase().includes(q)),
    );
  }, [books, query]);

  const categoryName = (b: Book) =>
    b.categoryName ?? categories.find((c) => c.id === b.categoryId)?.name;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget; // capture before awaiting
    const data = new FormData(form);

    const title = String(data.get('title') ?? '').trim();
    const price = Number(data.get('price'));
    const file = data.get('file');

    if (!title) return setFormError('Enter a title.');
    if (!Number.isFinite(price) || price < 0) return setFormError('Enter a valid price in KES.');
    if (!(file instanceof File) || file.size === 0) return setFormError('Choose the book file to upload.');

    // Drop an empty optional cover so the server doesn't receive a 0-byte file.
    const cover = data.get('cover');
    if (cover instanceof File && cover.size === 0) data.delete('cover');

    setBusy(true);
    setFormError('');
    setNotice('');
    try {
      await booksApi.create(data);
      form.reset();
      setNotice(`"${title}" uploaded.`);
      await refreshBooks();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(book: Book) {
    setDeletingId(book.id);
    setNotice('');
    try {
      await booksApi.remove(book.id);
      setBooks((prev) => prev.filter((b) => b.id !== book.id));
      setNotice(`"${book.title}" deleted.`);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not delete the book.');
    } finally {
      setDeletingId(null);
      setConfirmId(null);
    }
  }

  return (
    <>
      <header>
        <h1 className="text-2xl font-black">Books</h1>
        <p className="text-sm text-slate-500">Upload new titles and manage what is in the store.</p>
      </header>

      {/* Upload form */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6">
        <h2 className="font-extrabold flex items-center gap-2">
          <CloudUpload className="w-5 h-5 text-blue-600" aria-hidden="true" /> Upload a book
        </h2>

        {categories.length === 0 && !loading && (
          <p className="mt-3 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
            No categories yet.{' '}
            <button type="button" onClick={onGoCategories} className="font-bold underline">
              Create a category
            </button>{' '}
            to organise your books.
          </p>
        )}

        <form onSubmit={onSubmit} className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-bold">
            Title
            <input name="title" type="text" required className={`${inputClass} mt-1 font-normal`} />
          </label>

          <label className="block text-sm font-bold">
            Author
            <input name="author" type="text" className={`${inputClass} mt-1 font-normal`} />
          </label>

          <label className="block text-sm font-bold">
            Price (KES)
            <input
              name="price"
              type="number"
              min={0}
              step={1}
              inputMode="numeric"
              required
              className={`${inputClass} mt-1 font-normal`}
            />
          </label>

          <label className="block text-sm font-bold">
            Category
            <select name="categoryId" defaultValue="" className={`${inputClass} mt-1 font-normal`}>
              <option value="">No category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-sm font-bold sm:col-span-2">
            Description
            <textarea
              name="description"
              rows={3}
              className={`${inputClass} mt-1 font-normal resize-y`}
            />
          </label>

          <label className="block text-sm font-bold">
            Book file
            <input
              name="file"
              type="file"
              required
              accept=".pdf,.epub,application/pdf,application/epub+zip"
              className="mt-1 block w-full text-sm font-normal file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-2 file:text-sm file:font-bold file:text-blue-700 hover:file:bg-blue-100"
            />
          </label>

          <label className="block text-sm font-bold">
            Cover image <span className="font-normal text-slate-500">(optional)</span>
            <input
              name="cover"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="mt-1 block w-full text-sm font-normal file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-2 file:text-sm file:font-bold file:text-blue-700 hover:file:bg-blue-100"
            />
          </label>

          <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-extrabold px-5 py-2.5 rounded-xl"
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <CloudUpload className="w-4 h-4" aria-hidden="true" />
              )}
              {busy ? 'Uploading…' : 'Upload book'}
            </button>
            {formError && (
              <p className="text-sm text-rose-600" role="alert">
                {formError}
              </p>
            )}
          </div>
        </form>
      </section>

      {/* List */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-extrabold">
            All books{!loading && <span className="text-slate-500 font-semibold"> ({books.length})</span>}
          </h2>
          <label className="relative block w-full sm:w-72">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search title, author or category"
              aria-label="Search books"
              className={`${inputClass} pl-9`}
            />
          </label>
        </div>

        {notice && (
          <p className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2" role="status">
            {notice}
          </p>
        )}
        {loadError && (
          <p className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2" role="alert">
            {loadError}
          </p>
        )}

        {loading ? (
          <div className="py-12 grid place-items-center">
            <Loader2 className="w-6 h-6 animate-spin text-blue-600" aria-label="Loading books" />
          </div>
        ) : filtered.length === 0 ? (
          <p className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
            {books.length === 0
              ? 'No books yet. Upload your first book above.'
              : 'No books match your search.'}
          </p>
        ) : (
          <ul className="bg-white rounded-2xl border border-slate-200 shadow-sm divide-y divide-slate-100">
            {filtered.map((book) => (
              <li key={book.id} className="flex items-center gap-4 p-4">
                <div className="w-12 h-16 shrink-0 rounded-lg bg-slate-100 overflow-hidden grid place-items-center">
                  {book.coverUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={book.coverUrl} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <FileText className="w-5 h-5 text-slate-400" aria-hidden="true" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <p className="font-bold truncate">{book.title}</p>
                  <p className="text-sm text-slate-500 truncate">
                    {[book.author, categoryName(book)].filter(Boolean).join(' · ') || 'No author or category'}
                  </p>
                </div>

                <p className="font-extrabold text-sm whitespace-nowrap">{money.format(book.price)}</p>

                {confirmId === book.id ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onDelete(book)}
                      disabled={deletingId === book.id}
                      className="inline-flex items-center gap-1.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-sm font-bold px-3 py-2 rounded-xl"
                    >
                      {deletingId === book.id && (
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      )}
                      Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmId(null)}
                      className="text-sm font-bold text-slate-600 hover:text-slate-900 px-2 py-2"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmId(book.id)}
                    aria-label={`Delete ${book.title}`}
                    className="p-2 rounded-xl text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}