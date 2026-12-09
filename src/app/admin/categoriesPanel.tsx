'use client';

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { createCategory, deleteCategory, listCategories, renameCategory } from '@/lib/adminApi';
import type { Category } from '@/lib/adminApi';

export default function CategoriesPanel() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [name, setName] = useState('');
  const [error, setError] = useState('');

  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    listCategories()
      .then((r) => {
        if (!cancelled) setCategories(r.categories);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load categories.');
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  async function run(action: () => Promise<unknown>) {
    setError('');
    try {
      await action();
      setReloadKey((k) => k + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    }
  }

  function add(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    void run(async () => {
      await createCategory(name.trim());
      setName('');
    });
  }

  return (
    <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4 max-w-2xl">
      <h2 className="text-lg font-black">Categories</h2>

      <form onSubmit={add} className="flex flex-col sm:flex-row gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New category, e.g. Robotics"
          aria-label="New category name"
          maxLength={40}
          className="w-full sm:flex-1 min-w-0 px-3 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <button className="inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-sm px-4 py-2.5 rounded-xl">
          <Plus className="w-4 h-4" aria-hidden="true" /> Add category
        </button>
      </form>

      {error && (
        <p className="text-sm text-rose-600" role="alert">
          {error}
        </p>
      )}

      {categories.length === 0 ? (
        <p className="text-sm text-slate-500">No categories yet. Add one above so you can assign books to it.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {categories.map((c) => (
            <li key={c.slug} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <p className="font-bold text-sm wrap-break-words">{c.name}</p>
                <p className="text-xs text-slate-500">
                  {c.bookCount} {c.bookCount === 1 ? 'book' : 'books'}
                </p>
              </div>
              <div className="flex gap-1.5 shrink-0">
                <button
                  type="button"
                  aria-label={`Rename ${c.name}`}
                  onClick={() => {
                    const next = window.prompt('New name for this category', c.name);
                    if (next && next.trim() && next.trim() !== c.name) void run(() => renameCategory(c.slug, next.trim()));
                  }}
                  className="p-2 rounded-lg bg-violet-100 text-violet-700 hover:bg-violet-200"
                >
                  <Pencil className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${c.name}`}
                  onClick={() => {
                    if (window.confirm(`Delete the category "${c.name}"?`)) void run(() => deleteCategory(c.slug));
                  }}
                  className="p-2 rounded-lg bg-rose-100 text-rose-700 hover:bg-rose-200"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}