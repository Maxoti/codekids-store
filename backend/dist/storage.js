"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createSignedDownloadUrl = createSignedDownloadUrl;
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
/** A signed link to the private PDF that works for five minutes and forces a download. */
function createSignedDownloadUrl(storageKey, title) {
    const safeName = `${title.replace(/[^A-Za-z0-9 ._-]/g, '').trim() || 'ebook'}.pdf`;
    return (0, s3_request_presigner_1.getSignedUrl)(client, new client_s3_1.GetObjectCommand({
        Bucket: config_1.config.s3.bucket,
        Key: storageKey,
        ResponseContentType: 'application/pdf',
        ResponseContentDisposition: `attachment; filename="${safeName}"`,
    }), { expiresIn: LINK_LIFETIME_SECONDS });
}
