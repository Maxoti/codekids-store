import { Router } from 'express';
import { createCategory, deleteCategory, listCategories, renameCategory } from '../../bookStore';
import { asyncHandler, HttpError } from '../../http';

export const adminCategoriesRouter = Router();

function nameOf(value: unknown): string {
  const name = typeof value === 'string' ? value.trim() : '';
  if (name.length < 2 || name.length > 40) {
    throw new HttpError(400, 'A category name must be 2 to 40 characters.');
  }
  return name;
}

function slugOf(value: string | undefined): string {
  const slug = value ?? '';
  if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(slug)) throw new HttpError(404, 'Category not found.');
  return slug;
}

function bodyOf(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

function toJson(row: { slug: string; name: string; book_count: number }) {
  return { slug: row.slug, name: row.name, bookCount: row.book_count };
}

// GET /api/admin/categories  ->  { categories }
adminCategoriesRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    res.json({ categories: (await listCategories()).map(toJson) });
  }),
);

// POST /api/admin/categories  { name }
adminCategoriesRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const category = await createCategory(nameOf(bodyOf(req.body).name));
    res.status(201).json(toJson(category));
  }),
);

// PATCH /api/admin/categories/:slug  { name }
adminCategoriesRouter.patch(
  '/:slug',
  asyncHandler(async (req, res) => {
    const slug = slugOf(req.params.slug);
    const name = nameOf(bodyOf(req.body).name);
    if (!(await renameCategory(slug, name))) throw new HttpError(404, 'Category not found.');
    res.json({ slug, name });
  }),
);

// DELETE /api/admin/categories/:slug  (only when no book uses it)
adminCategoriesRouter.delete(
  '/:slug',
  asyncHandler(async (req, res) => {
    if (!(await deleteCategory(slugOf(req.params.slug)))) {
      throw new HttpError(404, 'Category not found.');
    }
    res.json({ ok: true });
  }),
);
