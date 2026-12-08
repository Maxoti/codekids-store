"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.adminBooksRouter = void 0;
const express_1 = require("express");
const bookStore_1 = require("../../bookStore");
const http_1 = require("../../http");
const storage_1 = require("../../storage");
const books_1 = require("../books");
exports.adminBooksRouter = (0, express_1.Router)();
const MAX_PDF_BYTES = 200 * 1024 * 1024;
const MAX_COVER_BYTES = 2 * 1024 * 1024;
const MAX_PRICE_KES = 250_000; // M-Pesa's limit for one transaction
const COVER_EXTENSIONS = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
};
// ---------------------------------------------------------------------------
// Reading the request
// ---------------------------------------------------------------------------
function bodyOf(value) {
    return typeof value === 'object' && value !== null ? value : {};
}
function text(value, label, min, max) {
    if (typeof value !== 'string')
        throw new http_1.HttpError(400, `${label} is required.`);
    const trimmed = value.trim();
    if (trimmed.length < min)
        throw new http_1.HttpError(400, `${label} is required.`);
    if (trimmed.length > max)
        throw new http_1.HttpError(400, `${label} must be ${max} characters or fewer.`);
    return trimmed;
}
function wholeNumber(value, label, min, max) {
    const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
    if (typeof n !== 'number' || !Number.isInteger(n) || n < min || n > max) {
        throw new http_1.HttpError(400, `${label} must be a whole number from ${min} to ${max}.`);
    }
    return n;
}
async function categoryOf(value) {
    const slug = text(value, 'Category', 1, 80);
    if (!(await (0, bookStore_1.categoryExists)(slug)))
        throw new http_1.HttpError(400, 'Choose one of the listed categories.');
    return slug;
}
function ageOf(value) {
    if (!(0, bookStore_1.isAgeRange)(value))
        throw new http_1.HttpError(400, 'Choose an age range from the list.');
    return value;
}
function slugOf(value) {
    const slug = value ?? '';
    if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(slug))
        throw new http_1.HttpError(404, 'Book not found.');
    return slug;
}
async function requireBook(slugParam) {
    const book = await (0, bookStore_1.getBookRow)(slugOf(slugParam));
    if (!book)
        throw new http_1.HttpError(404, 'Book not found.');
    return book;
}
function toAdminBook(book, pdf) {
    return {
        slug: book.slug,
        title: book.title,
        description: book.description,
        categorySlug: book.category_slug,
        categoryName: book.category_name,
        ageRange: book.age_range,
        ageLabel: (0, bookStore_1.ageLabel)(book.age_range),
        priceKes: book.price_kes,
        chapters: book.chapters,
        status: book.status,
        hasCover: Boolean(book.cover_key),
        coverUrl: (0, books_1.coverUrlFor)(book),
        pdfUploaded: pdf.uploaded,
        pdfSize: pdf.size,
        orderCount: book.order_count,
        createdAt: book.created_at.toISOString(),
        updatedAt: book.updated_at.toISOString(),
    };
}
async function pdfState(book) {
    if (!book.pdf_key)
        return { uploaded: false, size: null };
    try {
        const info = await (0, storage_1.getObjectInfo)(book.pdf_key);
        return { uploaded: info !== null, size: info?.size ?? null };
    }
    catch (err) {
        console.error(`Storage check for "${book.slug}" failed:`, err instanceof Error ? err.message : err);
        return { uploaded: null, size: null };
    }
}
// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------
// GET /api/admin/books  ->  { books, ageRanges }
exports.adminBooksRouter.get('/', (0, http_1.asyncHandler)(async (_req, res) => {
    const rows = await (0, bookStore_1.listBooks)();
    const books = await Promise.all(rows.map(async (row) => toAdminBook(row, await pdfState(row))));
    res.json({
        books,
        ageRanges: bookStore_1.AGE_RANGES.map((value) => ({ value, label: (0, bookStore_1.ageLabel)(value) })),
    });
}));
// POST /api/admin/books  { title, description, categorySlug, ageRange, priceKes, chapters? }  ->  draft book
exports.adminBooksRouter.post('/', (0, http_1.asyncHandler)(async (req, res) => {
    const body = bodyOf(req.body);
    const book = await (0, bookStore_1.createBook)({
        title: text(body.title, 'Book title', 2, 80),
        description: typeof body.description === 'string' ? text(body.description, 'Description', 0, 300) : '',
        categorySlug: await categoryOf(body.categorySlug),
        ageRange: ageOf(body.ageRange),
        priceKes: wholeNumber(body.priceKes, 'Price', 1, MAX_PRICE_KES),
        chapters: body.chapters === undefined ? 6 : wholeNumber(body.chapters, 'Chapters', 1, 60),
    });
    res.status(201).json(toAdminBook(book, { uploaded: false, size: null }));
}));
// PATCH /api/admin/books/:slug  { any of the fields above, status }
exports.adminBooksRouter.patch('/:slug', (0, http_1.asyncHandler)(async (req, res) => {
    const book = await requireBook(req.params.slug);
    const body = bodyOf(req.body);
    const patch = {};
    if (body.title !== undefined)
        patch.title = text(body.title, 'Book title', 2, 80);
    if (body.description !== undefined)
        patch.description = text(body.description, 'Description', 0, 300);
    if (body.categorySlug !== undefined)
        patch.categorySlug = await categoryOf(body.categorySlug);
    if (body.ageRange !== undefined)
        patch.ageRange = ageOf(body.ageRange);
    if (body.priceKes !== undefined)
        patch.priceKes = wholeNumber(body.priceKes, 'Price', 1, MAX_PRICE_KES);
    if (body.chapters !== undefined)
        patch.chapters = wholeNumber(body.chapters, 'Chapters', 1, 60);
    if (body.status !== undefined) {
        if (body.status !== 'draft' && body.status !== 'published') {
            throw new http_1.HttpError(400, 'Status must be draft or published.');
        }
        if (body.status === 'published') {
            const pdf = await pdfState(book);
            if (pdf.uploaded !== true) {
                throw new http_1.HttpError(409, 'Upload the PDF before publishing this book.');
            }
        }
        patch.status = body.status;
    }
    const updated = await (0, bookStore_1.updateBook)(book.slug, patch);
    if (!updated)
        throw new http_1.HttpError(404, 'Book not found.');
    res.json(toAdminBook(updated, await pdfState(updated)));
}));
// POST /api/admin/books/:slug/uploads  { kind: 'pdf' | 'cover', size, contentType? }
//   -> { url, headers, key }   The browser PUTs the file to `url`, then calls /files below.
exports.adminBooksRouter.post('/:slug/uploads', (0, http_1.asyncHandler)(async (req, res) => {
    const book = await requireBook(req.params.slug);
    const body = bodyOf(req.body);
    if (body.kind === 'pdf') {
        wholeNumber(body.size, 'The PDF size', 1, MAX_PDF_BYTES);
        const key = `ebooks/${book.slug}/full-${Date.now()}.pdf`;
        const url = await (0, storage_1.createSignedUploadUrl)(key, 'application/pdf');
        res.json({ url, key, headers: { 'Content-Type': 'application/pdf' }, expiresInSeconds: 900 });
        return;
    }
    if (body.kind === 'cover') {
        const contentType = typeof body.contentType === 'string' ? body.contentType : '';
        const extension = COVER_EXTENSIONS[contentType];
        if (!extension)
            throw new http_1.HttpError(400, 'The cover must be a PNG, JPG or WEBP image.');
        wholeNumber(body.size, 'The cover size', 1, MAX_COVER_BYTES);
        const key = `covers/${book.slug}-${Date.now()}.${extension}`;
        const url = await (0, storage_1.createSignedUploadUrl)(key, contentType);
        res.json({ url, key, headers: { 'Content-Type': contentType }, expiresInSeconds: 900 });
        return;
    }
    throw new http_1.HttpError(400, 'Kind must be pdf or cover.');
}));
function startsWith(bytes, ...signature) {
    return signature.every((value, index) => bytes[index] === value);
}
function looksLikeCover(bytes, extension) {
    if (extension === 'png')
        return startsWith(bytes, 0x89, 0x50, 0x4e, 0x47);
    if (extension === 'jpg')
        return startsWith(bytes, 0xff, 0xd8, 0xff);
    // WEBP files read "RIFF", four size bytes, then "WEBP".
    return bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP';
}
// POST /api/admin/books/:slug/files  { kind, key }
//   Checks the uploaded file really is what it claims, then makes the book use it.
exports.adminBooksRouter.post('/:slug/files', (0, http_1.asyncHandler)(async (req, res) => {
    const book = await requireBook(req.params.slug);
    const body = bodyOf(req.body);
    const key = typeof body.key === 'string' ? body.key : '';
    if (body.kind === 'pdf') {
        if (!new RegExp(`^ebooks/${book.slug}/full-\\d{10,}\\.pdf$`).test(key)) {
            throw new http_1.HttpError(400, 'That is not an upload made for this book.');
        }
        const info = await (0, storage_1.getObjectInfo)(key);
        if (!info)
            throw new http_1.HttpError(409, 'The PDF did not arrive. Please upload it again.');
        const head = await (0, storage_1.readFirstBytes)(key, 5);
        if (info.size > MAX_PDF_BYTES || !head || head.toString('latin1') !== '%PDF-') {
            await (0, storage_1.deleteObject)(key);
            throw new http_1.HttpError(422, 'That file is not a valid PDF (or it is over 200 MB).');
        }
        const previous = await (0, bookStore_1.replaceBookFile)(book.slug, 'pdf', key);
        if (previous && previous !== key)
            await (0, storage_1.deleteObject)(previous);
    }
    else if (body.kind === 'cover') {
        const match = new RegExp(`^covers/${book.slug}-\\d{10,}\\.(png|jpg|webp)$`).exec(key);
        if (!match)
            throw new http_1.HttpError(400, 'That is not an upload made for this book.');
        const info = await (0, storage_1.getObjectInfo)(key);
        if (!info)
            throw new http_1.HttpError(409, 'The cover did not arrive. Please upload it again.');
        const head = await (0, storage_1.readFirstBytes)(key, 12);
        if (info.size > MAX_COVER_BYTES || !head || !looksLikeCover(head, match[1] ?? '')) {
            await (0, storage_1.deleteObject)(key);
            throw new http_1.HttpError(422, 'That file is not a valid PNG, JPG or WEBP image under 2 MB.');
        }
        const previous = await (0, bookStore_1.replaceBookFile)(book.slug, 'cover', key);
        if (previous && previous !== key)
            await (0, storage_1.deleteObject)(previous);
    }
    else {
        throw new http_1.HttpError(400, 'Kind must be pdf or cover.');
    }
    const updated = await requireBook(book.slug);
    res.json(toAdminBook(updated, await pdfState(updated)));
}));
// GET /api/admin/books/:slug/pdf-link  ->  { url }  (opens the PDF for five minutes)
exports.adminBooksRouter.get('/:slug/pdf-link', (0, http_1.asyncHandler)(async (req, res) => {
    const book = await requireBook(req.params.slug);
    if (!book.pdf_key || !(await (0, storage_1.getObjectInfo)(book.pdf_key))) {
        res.status(404).json((0, http_1.errorBody)('No PDF has been uploaded for this book yet.'));
        return;
    }
    res.json({ url: await (0, storage_1.createSignedPdfViewUrl)(book.pdf_key, book.title) });
}));
// DELETE /api/admin/books/:slug  (only books nobody has ordered)
exports.adminBooksRouter.delete('/:slug', (0, http_1.asyncHandler)(async (req, res) => {
    const book = await requireBook(req.params.slug);
    if (book.order_count > 0) {
        throw new http_1.HttpError(409, 'This book has orders, and buyers may still need their download. Unpublish it instead.');
    }
    await (0, bookStore_1.deleteBookRow)(book.slug);
    if (book.pdf_key)
        await (0, storage_1.deleteObject)(book.pdf_key);
    if (book.cover_key)
        await (0, storage_1.deleteObject)(book.cover_key);
    res.json({ ok: true });
}));
