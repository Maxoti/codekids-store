import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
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

/** A signed link to the private PDF that works for five minutes and forces a download. */
export function createSignedDownloadUrl(storageKey: string, title: string): Promise<string> {
  const safeName = `${title.replace(/[^A-Za-z0-9 ._-]/g, '').trim() || 'ebook'}.pdf`;

  return getSignedUrl(
    client,
    new GetObjectCommand({
      Bucket: config.s3.bucket,
      Key: storageKey,
      ResponseContentType: 'application/pdf',
      ResponseContentDisposition: `attachment; filename="${safeName}"`,
    }),
    { expiresIn: LINK_LIFETIME_SECONDS },
  );
}
