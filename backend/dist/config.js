"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.config = void 0;
require("dotenv/config");
function required(name) {
    const value = process.env[name];
    if (!value || !value.trim()) {
        throw new Error(`Missing environment variable: ${name}`);
    }
    return value.trim();
}
function optional(name, fallback = '') {
    const value = process.env[name];
    return value && value.trim() ? value.trim() : fallback;
}
function stripTrailingSlash(url) {
    return url.replace(/\/+$/, '');
}
const mpesaEnv = optional('MPESA_ENV', 'sandbox');
if (mpesaEnv !== 'sandbox' && mpesaEnv !== 'production') {
    throw new Error('MPESA_ENV must be "sandbox" or "production"');
}
const mpesaShortcode = required('MPESA_SHORTCODE');
exports.config = {
    nodeEnv: optional('NODE_ENV', 'production'),
    port: Number(optional('PORT', '3000')),
    // Where this API is reachable from the internet (HTTPS). Used for the Daraja
    // callback URL and for the download links sent to buyers.
    publicApiUrl: stripTrailingSlash(required('PUBLIC_API_URL')),
    // The storefront origin(s) allowed to call this API. Comma separated.
    frontendOrigins: required('FRONTEND_ORIGIN')
        .split(',')
        .map((origin) => stripTrailingSlash(origin.trim()))
        .filter(Boolean),
    db: {
        url: optional('DATABASE_URL'),
        host: optional('DB_HOST', 'localhost'),
        port: Number(optional('DB_PORT', '5432')),
        name: optional('DB_NAME'),
        user: optional('DB_USER'),
        password: optional('DB_PASSWORD'),
        ssl: optional('DB_SSL', 'false') === 'true',
    },
    mpesa: {
        env: mpesaEnv,
        consumerKey: required('MPESA_CONSUMER_KEY'),
        consumerSecret: required('MPESA_CONSUMER_SECRET'),
        passkey: required('MPESA_PASSKEY'),
        // Used to build the request password. For Buy Goods this is the STORE number.
        shortcode: mpesaShortcode,
        // Who receives the money. For Buy Goods this is the TILL number.
        // For Paybill it is the same as the shortcode.
        partyB: optional('MPESA_PARTY_B', mpesaShortcode),
        transactionType: optional('MPESA_TRANSACTION_TYPE', 'CustomerBuyGoodsOnline'),
        // Secret path segment so only Safaricom (who is told the URL) can post results.
        callbackSecret: required('MPESA_CALLBACK_SECRET'),
    },
    s3: {
        endpoint: optional('S3_ENDPOINT'), // R2: https://<ACCOUNT_ID>.r2.cloudflarestorage.com
        region: optional('S3_REGION', 'auto'),
        bucket: required('S3_BUCKET'),
        accessKeyId: required('S3_ACCESS_KEY_ID'),
        secretAccessKey: required('S3_SECRET_ACCESS_KEY'),
    },
    smtp: {
        host: optional('SMTP_HOST'),
        port: Number(optional('SMTP_PORT', '465')),
        secure: optional('SMTP_SECURE', 'true') === 'true',
        user: optional('SMTP_USER'),
        password: optional('SMTP_PASSWORD'),
        from: optional('SMTP_FROM'),
    },
    downloads: {
        maxPerLink: Number(optional('DOWNLOAD_MAX_PER_LINK', '5')),
        linkValidDays: Number(optional('DOWNLOAD_LINK_DAYS', '14')),
    },
};
if (!exports.config.db.url && !(exports.config.db.name && exports.config.db.user)) {
    throw new Error('Set DATABASE_URL, or DB_NAME and DB_USER (and DB_PASSWORD)');
}
