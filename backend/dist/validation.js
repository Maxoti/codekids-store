"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DOWNLOAD_TOKEN_PATTERN = exports.UUID_PATTERN = void 0;
exports.normalizePhone = normalizePhone;
exports.isValidEmail = isValidEmail;
exports.parseSlugs = parseSlugs;
/** Accepts 07xx, 01xx, 7xx, 254..., +254... and returns 2547XXXXXXXX or null. */
function normalizePhone(input) {
    if (typeof input !== 'string')
        return null;
    const digits = input.replace(/[\s\-()]/g, '').replace(/^\+/, '');
    if (/^0[17]\d{8}$/.test(digits))
        return `254${digits.slice(1)}`;
    if (/^254[17]\d{8}$/.test(digits))
        return digits;
    if (/^[17]\d{8}$/.test(digits))
        return `254${digits}`;
    return null;
}
function isValidEmail(input) {
    if (typeof input !== 'string')
        return false;
    const email = input.trim();
    return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}
/** Returns a de-duplicated list of slugs, or null if the input is not a sensible list. */
function parseSlugs(input) {
    if (!Array.isArray(input) || input.length === 0 || input.length > 20)
        return null;
    if (!input.every((slug) => typeof slug === 'string' && /^[a-z0-9-]{1,80}$/.test(slug))) {
        return null;
    }
    return [...new Set(input)];
}
exports.UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
exports.DOWNLOAD_TOKEN_PATTERN = /^[a-f0-9]{48}$/;
