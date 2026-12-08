import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { config } from './config';

const client = new S3Client({
  region: config.s3.region,
  endpoint: config.s3.endpoint || undefined,
  forcePathStyle: Boolean(config.s3.endpoint),
  credentials: {
    accessKeyId: config.s3.accessKeyId,
    secretAccessKey: config.s3.secretAccessKey,
  },
  // R2 and other S3-compatible stores do not need the newer checksum extras.
  requestChecksumCalculation: 'WHEN_REQUIRED',
  responseChecksumValidation: 'WHEN_REQUIRED',
});

const LINK_LIFETIME_SECONDS = 300;
const UPLOAD_LIFETIME_SECONDS = 900;
const COVER_LINK_LIFETIME_SECONDS = 3600;

function safeFileName(title: string): string {
  return `${title.replace(/[^A-Za-z0-9 ._-]/g, '').trim() || 'ebook'}.pdf`;
}

/** A signed link to the private PDF that works for five minutes and forces a download. */
export function createSignedDownloadUrl(storageKey: string, title: string): Promise<string> {
  return getSignedUrl(
    client,
    new GetObjectCommand({
      Bucket: config.s3.bucket,
      Key: storageKey,
      ResponseContentType: 'application/pdf',
      ResponseContentDisposition: `attachment; filename="${safeFileName(title)}"`,
    }),
    { expiresIn: LINK_LIFETIME_SECONDS },
  );
}

/** A five-minute link that opens the PDF in the browser (used by the admin preview button). */
export function createSignedPdfViewUrl(storageKey: string, title: string): Promise<string> {
  return getSignedUrl(
    client,
    new GetObjectCommand({
      Bucket: config.s3.bucket,
      Key: storageKey,
      ResponseContentType: 'application/pdf',
      ResponseContentDisposition: `inline; filename="${safeFileName(title)}"`,
    }),
    { expiresIn: LINK_LIFETIME_SECONDS },
  );
}

/** A one-hour link to a cover image. The public cover endpoint redirects to it. */
export function createSignedCoverUrl(storageKey: string): Promise<string> {
  return getSignedUrl(
    client,
    new GetObjectCommand({ Bucket: config.s3.bucket, Key: storageKey }),
    { expiresIn: COVER_LINK_LIFETIME_SECONDS },
  );
}

/**
 * A fifteen-minute link the browser can PUT a file to. The content type is part of the
 * signature, so the browser must send exactly the type that was approved.
 */
export function createSignedUploadUrl(storageKey: string, contentType: string): Promise<string> {
  return getSignedUrl(
    client,
    new PutObjectCommand({ Bucket: config.s3.bucket, Key: storageKey, ContentType: contentType }),
    { expiresIn: UPLOAD_LIFETIME_SECONDS, signableHeaders: new Set(['content-type']) },
  );
}

function isNotFound(err: unknown): boolean {
  const e = err as { name?: string; $metadata?: { httpStatusCode?: number } };
  return e.name === 'NotFound' || e.name === 'NoSuchKey' || e.$metadata?.httpStatusCode === 404;
}

export interface StoredObjectInfo {
  size: number;
}

/** Size of a stored file, or null when it does not exist. */
export async function getObjectInfo(storageKey: string): Promise<StoredObjectInfo | null> {
  try {
    const out = await client.send(new HeadObjectCommand({ Bucket: config.s3.bucket, Key: storageKey }));
    return { size: out.ContentLength ?? 0 };
  } catch (err) {
    if (isNotFound(err)) return null;
    throw err;
  }
}

/** The first few bytes of a stored file, used to check it really is a PDF or an image. */
export async function readFirstBytes(storageKey: string, count: number): Promise<Buffer | null> {
  try {
    const out = await client.send(
      new GetObjectCommand({
        Bucket: config.s3.bucket,
        Key: storageKey,
        Range: `bytes=0-${count - 1}`,
      }),
    );
    if (!out.Body) return null;
    return Buffer.from(await out.Body.transformToByteArray());
  } catch (err) {
    if (isNotFound(err)) return null;
    throw err;
  }
}

/** Removes a file. A failure is logged and ignored: a leftover file is harmless. */
export async function deleteObject(storageKey: string): Promise<void> {
  try {
    await client.send(new DeleteObjectCommand({ Bucket: config.s3.bucket, Key: storageKey }));
  } catch (err) {
    console.error(`Could not delete "${storageKey}":`, err instanceof Error ? err.message : err);
  }
}
