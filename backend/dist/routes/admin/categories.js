"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.adminCategoriesRouter = void 0;
const express_1 = require("express");
const bookStore_1 = require("../../bookStore");
const http_1 = require("../../http");
exports.adminCategoriesRouter = (0, express_1.Router)();
function nameOf(value) {
    const name = typeof value === 'string' ? value.trim() : '';
    if (name.length < 2 || name.length > 40) {
        throw new http_1.HttpError(400, 'A category name must be 2 to 40 characters.');
    }
    return name;
}
function slugOf(value) {
    const slug = value ?? '';
    if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(slug))
        throw new http_1.HttpError(404, 'Category not found.');
    return slug;
}
function bodyOf(value) {
    return typeof value === 'object' && value !== null ? value : {};
}
function toJson(row) {
    return { slug: row.slug, name: row.name, bookCount: row.book_count };
}
// GET /api/admin/categories  ->  { categories }
exports.adminCategoriesRouter.get('/', (0, http_1.asyncHandler)(async (_req, res) => {
    res.json({ categories: (await (0, bookStore_1.listCategories)()).map(toJson) });
}));
// POST /api/admin/categories  { name }
exports.adminCategoriesRouter.post('/', (0, http_1.asyncHandler)(async (req, res) => {
    const category = await (0, bookStore_1.createCategory)(nameOf(bodyOf(req.body).name));
    res.status(201).json(toJson(category));
}));
// PATCH /api/admin/categories/:slug  { name }
exports.adminCategoriesRouter.patch('/:slug', (0, http_1.asyncHandler)(async (req, res) => {
    const slug = slugOf(req.params.slug);
    const name = nameOf(bodyOf(req.body).name);
    if (!(await (0, bookStore_1.renameCategory)(slug, name)))
        throw new http_1.HttpError(404, 'Category not found.');
    res.json({ slug, name });
}));
// DELETE /api/admin/categories/:slug  (only when no book uses it)
exports.adminCategoriesRouter.delete('/:slug', (0, http_1.asyncHandler)(async (req, res) => {
    if (!(await (0, bookStore_1.deleteCategory)(slugOf(req.params.slug)))) {
        throw new http_1.HttpError(404, 'Category not found.');
    }
    res.json({ ok: true });
}));
