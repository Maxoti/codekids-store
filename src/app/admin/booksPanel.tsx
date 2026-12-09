'use client';

import { useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { CloudUpload, Eye, Loader2, Pencil, Trash2, X } from 'lucide-react';
import {
  checkFile,
  createBook,
  deleteBook,
  formatBytes,
  listBooks,
  listCategories,
  pdfLink,
  updateBook,
  uploadFile,
} from '@/lib/adminApi';
import type { AdminBook, AgeOption, Category } from '@/lib/adminApi';
import { formatKes } from '@/lib/checkout';

const INPUT =
  'w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500';
const BUTTON =
  'inline-flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-extrabold text-sm px-5 py-2.5 rounded-xl';

const msg = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong.');

interface Draft {
  title: string;
  description: string;
  categorySlug: string;
  ageRange: string;
  price: string;
  chapters: string;
}
const EMPTY: Draft = { title: '', description: '', categorySlug: '', ageRange: '', price: '999', chapters: '6' };

type Notice = { kind: 'ok' | 'error'; text: string } | null;

// ---------------------------------------------------------------------------

export default function BooksPanel({ onGoCategories }: { onGoCategories: () => void }) {
  const [books, setBooks] = useState<AdminBook[]>([]);
  const [ages, setAges] = useState<AgeOption[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [editing, setEditing] = useState<AdminBook | null>(null);

  const [reloadKey, setReloadKey] = useState(0);

  // State is only set inside the promise callbacks, never synchronously in the effect body.
  useEffect(() => {
    let cancelled = false;
    Promise.all([listBooks(), listCategories()])
      .then(([b, c]) => {
        if (cancelled) return;
        setBooks(b.books);
        setAges(b.ageRanges);
        setCategories(c.categories);
      })
      .catch((err) => {
        if (!cancelled) setNotice({ kind: 'error', text: msg(err) });
      })
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const report = (kind: 'ok' | 'error', text: string) => {
    setNotice({ kind, text });
    setReloadKey((k) => k + 1);
  };

  async function preview(slug: string) {
    const tab = window.open('', '_blank');
    try {
      const { url } = await pdfLink(slug);
      if (tab) tab.location.href = url;
      else setNotice({ kind: 'error', text: 'Your browser blocked the preview window. Allow pop-ups for this site.' });
    } catch (err) {
      tab?.close();
      setNotice({ kind: 'error', text: msg(err) });
    }
  }

  async function togglePublish(book: AdminBook) {
    const next = book.status === 'published' ? 'draft' : 'published';
    try {
      await updateBook(book.slug, { status: next });
      report('ok', next === 'published' ? `"${book.title}" is now live.` : `"${book.title}" is now hidden from the store.`);
    } catch (err) {
      report('error', msg(err));
    }
  }

  async function remove(book: AdminBook) {
    if (!window.confirm(`Delete "${book.title}" and its files? This cannot be undone.`)) return;
    try {
      await deleteBook(book.slug);
      report('ok', `"${book.title}" was deleted.`);
    } catch (err) {
      report('error', msg(err));
    }
  }

  return (
    <>
      <header>
        <h1 className="text-2xl font-black">Books</h1>
        <p className="text-sm text-slate-500">Upload new titles and manage what is in the store.</p>
      </header>

      {notice && (
        <div
          role={notice.kind === 'error' ? 'alert' : 'status'}
          className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            notice.kind === 'error' ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss">
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <UploadForm ages={ages} categories={categories} onGoCategories={onGoCategories} onDone={report} />

      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm">
        <h2 className="px-5 pt-5 text-lg font-black">
          Uploaded books <span className="text-slate-400">({books.length})</span>
        </h2>
        {!loaded ? (
          <p className="p-5 text-sm text-slate-500">Loading…</p>
        ) : books.length === 0 ? (
          <p className="p-5 text-sm text-slate-500">No books yet. Use the form above to upload your first one.</p>
        ) : (
          <div className="overflow-x-auto p-2">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-500">
                  <th className="p-3 font-bold">Cover</th>
                  <th className="p-3 font-bold">Title</th>
                  <th className="p-3 font-bold">Category</th>
                  <th className="p-3 font-bold">Age</th>
                  <th className="p-3 font-bold">Price</th>
                  <th className="p-3 font-bold">PDF</th>
                  <th className="p-3 font-bold">Status</th>
                  <th className="p-3 font-bold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {books.map((book) => (
                  <tr key={book.slug}>
                    <td className="p-3">
                      {book.coverUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={book.coverUrl} alt="" className="w-9 h-12 rounded object-cover bg-slate-100" />
                      ) : (
                        <div className="w-9 h-12 rounded bg-slate-100" />
                      )}
                    </td>
                    <td className="p-3 font-bold">{book.title}</td>
                    <td className="p-3">{book.categoryName ?? '—'}</td>
                    <td className="p-3 whitespace-nowrap">{book.ageLabel}</td>
                    <td className="p-3 whitespace-nowrap">{formatKes(book.priceKes)}</td>
                    <td className="p-3 whitespace-nowrap">
                      {book.pdfUploaded === true ? (
                        <span className="text-emerald-700">{book.pdfSize ? formatBytes(book.pdfSize) : 'Uploaded'}</span>
                      ) : book.pdfUploaded === false ? (
                        <span className="text-amber-700 font-bold">Missing</span>
                      ) : (
                        <span className="text-slate-500">Unchecked</span>
                      )}
                    </td>
                    <td className="p-3">
                      <button
                        type="button"
                        onClick={() => void togglePublish(book)}
                        title={book.status === 'published' ? 'Click to hide from the store' : 'Click to publish'}
                        className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                          book.status === 'published' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {book.status === 'published' ? 'Published' : 'Draft'}
                      </button>
                    </td>
                    <td className="p-3">
                      <div className="flex gap-1.5">
                        <IconButton label={`Preview PDF of ${book.title}`} tone="blue" onClick={() => void preview(book.slug)}>
                          <Eye className="w-4 h-4" aria-hidden="true" />
                        </IconButton>
                        <IconButton label={`Edit ${book.title}`} tone="violet" onClick={() => setEditing(book)}>
                          <Pencil className="w-4 h-4" aria-hidden="true" />
                        </IconButton>
                        <IconButton label={`Delete ${book.title}`} tone="rose" onClick={() => void remove(book)}>
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </IconButton>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editing && (
        <EditDialog
          book={editing}
          ages={ages}
          categories={categories}
          onClose={() => setEditing(null)}
          onSaved={(text) => {
            setEditing(null);
            report('ok', text);
          }}
        />
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Pieces
// ---------------------------------------------------------------------------

function IconButton({
  label,
  tone,
  onClick,
  children,
}: {
  label: string;
  tone: 'blue' | 'violet' | 'rose';
  onClick: () => void;
  children: ReactNode;
}) {
  const colors = {
    blue: 'bg-blue-100 text-blue-700 hover:bg-blue-200',
    violet: 'bg-violet-100 text-violet-700 hover:bg-violet-200',
    rose: 'bg-rose-100 text-rose-700 hover:bg-rose-200',
  }[tone];
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className={`p-2 rounded-lg ${colors}`}>
      {children}
    </button>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="text-xs font-bold text-slate-700 mb-1 block">{label}</span>
      {children}
    </label>
  );
}

function FilePick({
  label,
  hint,
  accept,
  file,
  onPick,
}: {
  label: string;
  hint: string;
  accept: string;
  file: File | null;
  onPick: (file: File | null) => void;
}) {
  return (
    <label className="block rounded-xl border-2 border-dashed border-slate-300 hover:border-blue-400 focus-within:ring-2 focus-within:ring-blue-500 p-3 cursor-pointer">
      <span className="text-xs font-bold text-slate-700 block">{label}</span>
      <span className="text-sm text-slate-500 break-all">{file ? `${file.name} (${formatBytes(file.size)})` : hint}</span>
      <input type="file" accept={accept} className="sr-only" onChange={(e) => onPick(e.target.files?.[0] ?? null)} />
    </label>
  );
}

function DetailsFields({
  draft,
  setDraft,
  ages,
  categories,
}: {
  draft: Draft;
  setDraft: (next: Draft) => void;
  ages: AgeOption[];
  categories: Category[];
}) {
  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
  return (
    <div className="grid sm:grid-cols-3 gap-4">
      <div className="sm:col-span-3">
        <Field label="Book title">
          <input
            className={INPUT}
            value={draft.title}
            maxLength={80}
            onChange={(e) => set({ title: e.target.value })}
            placeholder="e.g. Python for Kids: Beginner Guide"
          />
        </Field>
      </div>
      <Field label="Age range">
        <select className={INPUT} value={draft.ageRange || ages[0]?.value || ''} onChange={(e) => set({ ageRange: e.target.value })}>
          {ages.map((a) => (
            <option key={a.value} value={a.value}>
              {a.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Category">
        <select className={INPUT} value={draft.categorySlug} onChange={(e) => set({ categorySlug: e.target.value })}>
          <option value="">Choose a category</option>
          {categories.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Price (KES)">
        <input className={INPUT} inputMode="numeric" value={draft.price} onChange={(e) => set({ price: e.target.value })} />
      </Field>
      <div className="sm:col-span-2">
        <Field label="Short description (shown on the book card)">
          <textarea
            className={INPUT}
            rows={3}
            maxLength={300}
            value={draft.description}
            onChange={(e) => set({ description: e.target.value })}
            placeholder="Fun coding projects, smart bots, and step-by-step games"
          />
        </Field>
      </div>
      <Field label="Chapters">
        <input className={INPUT} inputMode="numeric" value={draft.chapters} onChange={(e) => set({ chapters: e.target.value })} />
      </Field>
    </div>
  );
}

/** Turns the form text into the numbers the API wants, or returns a message about what is wrong. */
function parseDraft(d: Draft, ages: AgeOption[]): string | { title: string; description: string; categorySlug: string; ageRange: string; priceKes: number; chapters: number } {
  if (d.title.trim().length < 2) return 'Enter the book title.';
  if (!d.categorySlug) return 'Choose a category.';
  const priceKes = Number(d.price);
  if (!Number.isInteger(priceKes) || priceKes < 1) return 'The price must be a whole number of KES.';
  const chapters = Number(d.chapters);
  if (!Number.isInteger(chapters) || chapters < 1 || chapters > 60) return 'Chapters must be a whole number from 1 to 60.';
  return {
    title: d.title.trim(),
    description: d.description.trim(),
    categorySlug: d.categorySlug,
    ageRange: d.ageRange || ages[0]?.value || '',
    priceKes,
    chapters,
  };
}

// ---------------------------------------------------------------------------
// Upload form
// ---------------------------------------------------------------------------

function UploadForm({
  ages,
  categories,
  onGoCategories,
  onDone,
}: {
  ages: AgeOption[];
  categories: Category[];
  onGoCategories: () => void;
  onDone: (kind: 'ok' | 'error', text: string) => void;
}) {
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [pdf, setPdf] = useState<File | null>(null);
  const [cover, setCover] = useState<File | null>(null);
  const [publish, setPublish] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const parsed = parseDraft(draft, ages);
    if (typeof parsed === 'string') return setError(parsed);
    if (!pdf) return setError('Choose the book PDF.');
    if (!cover) return setError('Choose a cover image.');
    const bad = checkFile('pdf', pdf) ?? checkFile('cover', cover);
    if (bad) return setError(bad);

    let slug = '';
    try {
      setBusy('Creating book…');
      slug = (await createBook(parsed)).slug;
      setBusy('Uploading PDF 0%');
      await uploadFile(slug, 'pdf', pdf, (f) => setBusy(`Uploading PDF ${Math.round(f * 100)}%`));
      setBusy('Uploading cover…');
      await uploadFile(slug, 'cover', cover);
      if (publish) {
        setBusy('Publishing…');
        await updateBook(slug, { status: 'published' });
      }
      setDraft(EMPTY);
      setPdf(null);
      setCover(null);
      onDone('ok', publish ? `"${parsed.title}" is live in the store.` : `"${parsed.title}" was saved as a draft.`);
    } catch (err) {
      const extra = slug ? ' The book was saved as a draft. Open Edit in the table below to finish it.' : '';
      setError(msg(err) + extra);
      if (slug) onDone('error', msg(err) + extra);
    } finally {
      setBusy('');
    }
  }

  return (
    <form onSubmit={submit} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4" noValidate>
      <h2 className="flex items-center gap-2 text-lg font-black">
        <CloudUpload className="w-5 h-5 text-blue-600" aria-hidden="true" /> Upload a book
      </h2>

      {categories.length === 0 && (
        <p className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-900">
          You need a category first.{' '}
          <button type="button" onClick={onGoCategories} className="font-bold underline">
            Create a category
          </button>
        </p>
      )}

      <DetailsFields draft={draft} setDraft={setDraft} ages={ages} categories={categories} />

      <div className="grid sm:grid-cols-2 gap-4">
        <FilePick label="Book PDF (up to 200 MB)" hint="Choose the PDF customers will download" accept="application/pdf,.pdf" file={pdf} onPick={setPdf} />
        <FilePick label="Cover image (PNG, JPG or WEBP, up to 2 MB)" hint="Choose a cover image" accept="image/png,image/jpeg,image/webp" file={cover} onPick={setCover} />
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} className="w-4 h-4" />
        Publish to the store as soon as the upload finishes
      </label>

      {error && (
        <p className="text-sm text-rose-600" role="alert">
          {error}
        </p>
      )}

      <button type="submit" disabled={Boolean(busy)} className={BUTTON}>
        {busy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <CloudUpload className="w-4 h-4" aria-hidden="true" />}
        {busy || 'Upload book'}
      </button>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Edit dialog
// ---------------------------------------------------------------------------

function EditDialog({
  book,
  ages,
  categories,
  onClose,
  onSaved,
}: {
  book: AdminBook;
  ages: AgeOption[];
  categories: Category[];
  onClose: () => void;
  onSaved: (text: string) => void;
}) {
  const [draft, setDraft] = useState<Draft>({
    title: book.title,
    description: book.description,
    categorySlug: book.categorySlug ?? '',
    ageRange: book.ageRange,
    price: String(book.priceKes),
    chapters: String(book.chapters),
  });
  const [pdf, setPdf] = useState<File | null>(null);
  const [cover, setCover] = useState<File | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  async function save(e: FormEvent) {
    e.preventDefault();
    setError('');
    const parsed = parseDraft(draft, ages);
    if (typeof parsed === 'string') return setError(parsed);
    const bad = (pdf && checkFile('pdf', pdf)) || (cover && checkFile('cover', cover));
    if (bad) return setError(bad);

    try {
      setBusy('Saving…');
      await updateBook(book.slug, parsed);
      if (pdf) {
        setBusy('Uploading PDF 0%');
        await uploadFile(book.slug, 'pdf', pdf, (f) => setBusy(`Uploading PDF ${Math.round(f * 100)}%`));
      }
      if (cover) {
        setBusy('Uploading cover…');
        await uploadFile(book.slug, 'cover', cover);
      }
      onSaved(`"${parsed.title}" was updated.`);
    } catch (err) {
      setError(msg(err));
      setBusy('');
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
      <form
        onSubmit={save}
        role="dialog"
        aria-modal="true"
        aria-label={`Edit ${book.title}`}
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white rounded-2xl shadow-2xl p-5 space-y-4"
        noValidate
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-black">Edit book</h2>
          <button type="button" onClick={onClose} disabled={Boolean(busy)} aria-label="Close" className="p-1.5 rounded-lg hover:bg-slate-100">
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <DetailsFields draft={draft} setDraft={setDraft} ages={ages} categories={categories} />

        <div className="grid sm:grid-cols-2 gap-4">
          <FilePick label="Replace the PDF" hint="Leave empty to keep the current PDF" accept="application/pdf,.pdf" file={pdf} onPick={setPdf} />
          <FilePick label="Replace the cover" hint="Leave empty to keep the current cover" accept="image/png,image/jpeg,image/webp" file={cover} onPick={setCover} />
        </div>

        {error && (
          <p className="text-sm text-rose-600" role="alert">
            {error}
          </p>
        )}

        <div className="flex gap-2">
          <button type="submit" disabled={Boolean(busy)} className={BUTTON}>
            {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            {busy || 'Save changes'}
          </button>
          <button type="button" onClick={onClose} disabled={Boolean(busy)} className="px-5 py-2.5 rounded-xl text-sm font-bold bg-slate-100 hover:bg-slate-200">
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}