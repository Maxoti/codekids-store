"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.booksRouter = void 0;
exports.coverUrlFor = coverUrlFor;
const express_1 = require("express");
const bookStore_1 = require("../bookStore");
const bookStore_2 = require("../bookStore");
const config_1 = require("../config");
const http_1 = require("../http");
const storage_1 = require("../storage");
exports.booksRouter = (0, express_1.Router)();
const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,79}$/;
/** Public address of a book's cover. It changes whenever the cover is replaced. */
function coverUrlFor(book) {
    if (!book.cover_key)
        return null;
    return `${config_1.config.publicApiUrl}/api/books/${book.slug}/cover?v=${book.updated_at.getTime()}`;
}
function isMissingTable(err) {
    return typeof err === 'object' && err !== null && err.code === '42P01';
}
// GET /api/books  ->  { books: [...] }  (published books, in the shape the storefront cards use)
exports.booksRouter.get('/', (0, http_1.asyncHandler)(async (_req, res) => {
    let rows;
    try {
        rows = await (0, bookStore_1.listPublishedBooks)();
    }
    catch (err) {
        if (isMissingTable(err)) {
            res.status(503).json((0, http_1.errorBody)('The catalog is not set up yet.'));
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
            ageBadge: (0, bookStore_2.ageLabel)(book.age_range),
            priceKes: book.price_kes,
            chapterCount: book.chapters,
            themeGradient: book.theme_gradient,
            accentColor: book.accent_color,
            coverUrl: coverUrlFor(book),
        })),
    });
}));
// GET /api/books/:slug/cover  ->  302 to a short-lived link for the cover image
exports.booksRouter.get('/:slug/cover', (0, http_1.asyncHandler)(async (req, res) => {
    const slug = req.params.slug ?? '';
    const book = SLUG_PATTERN.test(slug) ? await (0, bookStore_1.getBookRow)(slug) : null;
    if (!book || !book.cover_key) {
        res.status(404).type('text/plain').send('No cover.');
        return;
    }
    const url = await (0, storage_1.createSignedCoverUrl)(book.cover_key);
    res.set('Cache-Control', 'public, max-age=300');
    res.redirect(302, url);
}));
