"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createSignedDownloadUrl = createSignedDownloadUrl;
exports.createSignedPdfViewUrl = createSignedPdfViewUrl;
exports.createSignedCoverUrl = createSignedCoverUrl;
exports.createSignedUploadUrl = createSignedUploadUrl;
exports.getObjectInfo = getObjectInfo;
exports.readFirstBytes = readFirstBytes;
exports.deleteObject = deleteObject;
const client_s3_1 = require("@aws-sdk/client-s3");
const s3_request_presigner_1 = require("@aws-sdk/s3-request-presigner");
const config_1 = require("./config");
const client = new client_s3_1.S3Client({
    region: config_1.config.s3.region,
    endpoint: config_1.config.s3.endpoint || undefined,
    forcePathStyle: Boolean(config_1.config.s3.endpoint),
    credentials: {
        accessKeyId: config_1.config.s3.accessKeyId,
        secretAccessKey: config_1.config.s3.secretAccessKey,
    },
    // R2 and other S3-compatible stores do not need the newer checksum extras.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
});
const LINK_LIFETIME_SECONDS = 300;
const UPLOAD_LIFETIME_SECONDS = 900;
const COVER_LINK_LIFETIME_SECONDS = 3600;
function safeFileName(title) {
    return `${title.replace(/[^A-Za-z0-9 ._-]/g, '').trim() || 'ebook'}.pdf`;
}
/** A signed link to the private PDF that works for five minutes and forces a download. */
function createSignedDownloadUrl(storageKey, title) {
    return (0, s3_request_presigner_1.getSignedUrl)(client, new client_s3_1.GetObjectCommand({
        Bucket: config_1.config.s3.bucket,
        Key: storageKey,
        ResponseContentType: 'application/pdf',
        ResponseContentDisposition: `attachment; filename="${safeFileName(title)}"`,
    }), { expiresIn: LINK_LIFETIME_SECONDS });
}
/** A five-minute link that opens the PDF in the browser (used by the admin preview button). */
function createSignedPdfViewUrl(storageKey, title) {
    return (0, s3_request_presigner_1.getSignedUrl)(client, new client_s3_1.GetObjectCommand({
        Bucket: config_1.config.s3.bucket,
        Key: storageKey,
        ResponseContentType: 'application/pdf',
        ResponseContentDisposition: `inline; filename="${safeFileName(title)}"`,
    }), { expiresIn: LINK_LIFETIME_SECONDS });
}
/** A one-hour link to a cover image. The public cover endpoint redirects to it. */
function createSignedCoverUrl(storageKey) {
    return (0, s3_request_presigner_1.getSignedUrl)(client, new client_s3_1.GetObjectCommand({ Bucket: config_1.config.s3.bucket, Key: storageKey }), { expiresIn: COVER_LINK_LIFETIME_SECONDS });
}
/**
 * A fifteen-minute link the browser can PUT a file to. The content type is part of the
 * signature, so the browser must send exactly the type that was approved.
 */
function createSignedUploadUrl(storageKey, contentType) {
    return (0, s3_request_presigner_1.getSignedUrl)(client, new client_s3_1.PutObjectCommand({ Bucket: config_1.config.s3.bucket, Key: storageKey, ContentType: contentType }), { expiresIn: UPLOAD_LIFETIME_SECONDS, signableHeaders: new Set(['content-type']) });
}
function isNotFound(err) {
    const e = err;
    return e.name === 'NotFound' || e.name === 'NoSuchKey' || e.$metadata?.httpStatusCode === 404;
}
/** Size of a stored file, or null when it does not exist. */
async function getObjectInfo(storageKey) {
    try {
        const out = await client.send(new client_s3_1.HeadObjectCommand({ Bucket: config_1.config.s3.bucket, Key: storageKey }));
        return { size: out.ContentLength ?? 0 };
    }
    catch (err) {
        if (isNotFound(err))
            return null;
        throw err;
    }
}
/** The first few bytes of a stored file, used to check it really is a PDF or an image. */
async function readFirstBytes(storageKey, count) {
    try {
        const out = await client.send(new client_s3_1.GetObjectCommand({
            Bucket: config_1.config.s3.bucket,
            Key: storageKey,
            Range: `bytes=0-${count - 1}`,
        }));
        if (!out.Body)
            return null;
        return Buffer.from(await out.Body.transformToByteArray());
    }
    catch (err) {
        if (isNotFound(err))
            return null;
        throw err;
    }
}
/** Removes a file. A failure is logged and ignored: a leftover file is harmless. */
async function deleteObject(storageKey) {
    try {
        await client.send(new client_s3_1.DeleteObjectCommand({ Bucket: config_1.config.s3.bucket, Key: storageKey }));
    }
    catch (err) {
        console.error(`Could not delete "${storageKey}":`, err instanceof Error ? err.message : err);
    }
}
