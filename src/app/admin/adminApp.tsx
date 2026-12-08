'use client';

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { BookOpen, CloudUpload, Loader2, LogOut, Tags } from 'lucide-react';
import { AdminError, checkSession, clearKey, getKey, setKey } from '@/lib/adminApi';
import BooksPanel from './booksPanel';
import CategoriesPanel from './categoriesPanel';

type Tab = 'books' | 'categories';

const TABS: { id: Tab; label: string; Icon: typeof BookOpen }[] = [
  { id: 'books', label: 'Books', Icon: CloudUpload },
  { id: 'categories', label: 'Categories', Icon: Tags },
];

export default function AdminApp() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [tab, setTab] = useState<Tab>('books');

  useEffect(() => {
    const signedOut = () => setAuthed(false);
    window.addEventListener('admin-unauthorized', signedOut);

    if (!getKey()) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setAuthed(false);
    } else {
      checkSession()
        .then(() => setAuthed(true))
        .catch((err) => {
          if (err instanceof AdminError && err.status === 401) clearKey();
          setAuthed(false);
        });
    }
    return () => window.removeEventListener('admin-unauthorized', signedOut);
  }, []);

  if (authed === null) {
    return (
      <div className="min-h-screen grid place-items-center bg-slate-50">
        <Loader2 className="w-6 h-6 animate-spin text-blue-600" aria-label="Loading" />
      </div>
    );
  }
  if (!authed) return <Login onSuccess={() => setAuthed(true)} />;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 md:flex">
      <aside className="md:w-60 shrink-0 bg-blue-900 text-white md:min-h-screen md:sticky md:top-0 md:self-start">
        <div className="flex items-center gap-2.5 px-5 py-4">
          <div className="w-10 h-10 rounded-xl bg-amber-400 border-2 border-slate-900 flex items-center justify-center shadow-[0_3px_0_#0F172A]">
            <BookOpen className="w-5 h-5 text-slate-900" aria-hidden="true" />
          </div>
          <span className="font-black text-lg leading-tight">
            CodeKids <span className="text-amber-300">Hub</span>
          </span>
        </div>
        <nav className="flex md:flex-col gap-1 px-3 pb-3 md:pb-0" aria-label="Admin sections">
          {TABS.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              aria-current={tab === id ? 'page' : undefined}
              className={`flex items-center gap-2.5 px-4 py-2.5 rounded-xl text-sm font-bold transition ${
                tab === id ? 'bg-blue-600 shadow-sm' : 'text-blue-100 hover:bg-blue-800'
              }`}
            >
              <Icon className="w-4 h-4" aria-hidden="true" /> {label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              clearKey();
              setAuthed(false);
            }}
            className="flex items-center gap-2.5 px-4 py-2.5 rounded-xl text-sm font-bold text-blue-100 hover:bg-blue-800 md:mt-6 ml-auto md:ml-0"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" /> Log out
          </button>
        </nav>
      </aside>

      <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 space-y-6">
        {tab === 'books' ? <BooksPanel onGoCategories={() => setTab('categories')} /> : <CategoriesPanel />}
      </main>
    </div>
  );
}

function Login({ onSuccess }: { onSuccess: () => void }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!value.trim()) return;
    setBusy(true);
    setError('');
    setKey(value.trim());
    try {
      await checkSession();
      onSuccess();
    } catch (err) {
      clearKey();
      setError(err instanceof Error ? err.message : 'Could not sign in.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen grid place-items-center bg-linear-to-br from-blue-700 to-sky-500 p-4">
      <form onSubmit={submit} className="w-full max-w-sm bg-white rounded-2xl shadow-xl p-6 space-y-4">
        <div>
          <h1 className="text-xl font-black">Admin sign in</h1>
          <p className="text-sm text-slate-500">Enter the access key set as ADMIN_TOKEN on the server.</p>
        </div>
        <input
          type="password"
          autoComplete="current-password"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Access key"
          aria-label="Access key"
          className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        {error && (
          <p className="text-sm text-rose-600" role="alert">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="w-full inline-flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-extrabold py-2.5 rounded-xl"
        >
          {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />} Sign in
        </button>
      </form>
    </div>
  );
}