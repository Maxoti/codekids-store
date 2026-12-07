"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getBooks = getBooks;
exports.getBook = getBook;
// The server's own price list. Prices and file locations are read from here,
// never from the browser, so a visitor cannot change what they pay.
const catalog_json_1 = __importDefault(require("./data/catalog.json"));
const bySlug = new Map();
for (const book of catalog_json_1.default) {
    if (!book.slug || !book.title || !Number.isInteger(book.priceKes) || book.priceKes <= 0) {
        throw new Error(`Invalid catalog entry: ${JSON.stringify(book)}`);
    }
    if (!book.privateStorageKey) {
        throw new Error(`Catalog entry "${book.slug}" has no privateStorageKey`);
    }
    if (bySlug.has(book.slug)) {
        throw new Error(`Duplicate catalog slug: ${book.slug}`);
    }
    bySlug.set(book.slug, book);
}
/** Returns the books for the given slugs, or null if any slug is unknown. */
function getBooks(slugs) {
    const found = [];
    for (const slug of slugs) {
        const book = bySlug.get(slug);
        if (!book)
            return null;
        found.push(book);
    }
    return found;
}
function getBook(slug) {
    return bySlug.get(slug) ?? null;
}
