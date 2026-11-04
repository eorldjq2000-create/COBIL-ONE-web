import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { r2Client } from '@/lib/r2';
import { PRESIGNED_URL_EXPIRES_IN } from './docConstants';

export class StorageConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StorageConfigError';
  }
}

export function getDocsBucketName(): string {
  const bucket = (
    process.env.R2_DOCS_BUCKET ||
    process.env.R2_BUCKET_NAME ||
    ''
  ).trim();
  return bucket;
}

export function isStorageConfigured(): boolean {
  const accountId = (process.env.R2_ACCOUNT_ID || '').trim();
  const accessKey = (process.env.R2_ACCESS_KEY_ID || '').trim();
  const secretKey = (process.env.R2_SECRET_ACCESS_KEY || '').trim();
  const bucket = getDocsBucketName();
  return Boolean(accountId && accessKey && secretKey && bucket);
}

export function assertStorageConfig(): string {
  if (!isStorageConfigured()) {
    throw new StorageConfigError('R2 storage is not configured');
  }
  return getDocsBucketName();
}

export async function presignDocUpload(
  key: string,
  mime: string,
  sizeBytes: number
): Promise<{ upload_url: string; expires_in: number }> {
  const bucket = assertStorageConfig();
  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    ContentType: mime,
    ContentLength: sizeBytes,
  });

  const upload_url = await getSignedUrl(r2Client as any, command as any, {
    expiresIn: PRESIGNED_URL_EXPIRES_IN,
    signableHeaders: new Set(['content-type', 'content-length']),
  });

  return { upload_url, expires_in: PRESIGNED_URL_EXPIRES_IN };
}

export async function presignDocDownload(
  key: string
): Promise<{ download_url: string; expires_in: number }> {
  const bucket = assertStorageConfig();
  const command = new GetObjectCommand({
    Bucket: bucket,
    Key: key,
  });

  const download_url = await getSignedUrl(r2Client as any, command as any, {
    expiresIn: PRESIGNED_URL_EXPIRES_IN,
  });

  return { download_url, expires_in: PRESIGNED_URL_EXPIRES_IN };
}

export async function headDocObject(
  key: string
): Promise<{ exists: boolean; contentLength: number }> {
  const bucket = assertStorageConfig();
  try {
    const resp = await r2Client.send(
      new HeadObjectCommand({ Bucket: bucket, Key: key })
    );
    return {
      exists: true,
      contentLength: typeof resp.ContentLength === 'number' ? resp.ContentLength : 0,
    };
  } catch (err: any) {
    if (err?.$metadata?.httpStatusCode === 404 || err?.name === 'NotFound') {
      return { exists: false, contentLength: 0 };
    }
    throw err;
  }
}

export async function readDocHeaderBytes(
  key: string,
  maxBytes = 8192
): Promise<Uint8Array | null> {
  const bucket = assertStorageConfig();
  try {
    const resp = await r2Client.send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: key,
        Range: `bytes=0-${maxBytes - 1}`,
      })
    );
    if (!resp.Body) return null;
    const byteArray = await (resp.Body as any).transformToByteArray();
    return byteArray;
  } catch {
    return null;
  }
}

export async function deleteDocObject(key: string): Promise<void> {
  const bucket = assertStorageConfig();
  try {
    await r2Client.send(
      new DeleteObjectCommand({ Bucket: bucket, Key: key })
    );
  } catch (err) {
    console.warn('[DocStorage] Failed to delete object:', key, err);
  }
}
