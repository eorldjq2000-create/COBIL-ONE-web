import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { r2Client } from '@/lib/r2';
import {
  TRADE_LIMITS,
  TradeAdapterError,
  TradeMime,
  TradeObjectStore,
} from './tradeAdapterTypes';

const UP_REGEX = /^trade-docs\/[A-Za-z0-9_-]{1,64}\/[A-Za-z0-9_-]{1,64}\/up\/([0-9]|1[0-9])$/;
const FIN_REGEX = /^trade-docs\/[A-Za-z0-9_-]{1,64}\/[A-Za-z0-9_-]{1,64}\/v1\/([0-9]|1[0-9])\.(pdf|png|jpg)$/;
const ALLOWED_MIMES = new Set(['application/pdf', 'image/png', 'image/jpeg']);

export function assertSegment(seg: string): void {
  if (typeof seg !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(seg)) throw new TradeAdapterError('STORE_ERROR');
}

export function assertN(n: number): void {
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > 19) throw new TradeAdapterError('STORE_ERROR');
}

export function assertExt(ext: string): asserts ext is 'pdf' | 'png' | 'jpg' {
  if (ext !== 'pdf' && ext !== 'png' && ext !== 'jpg') throw new TradeAdapterError('STORE_ERROR');
}

export function tradeUploadKey(cc: string, docId: string, n: number): string {
  assertSegment(cc);
  assertSegment(docId);
  assertN(n);
  return `trade-docs/${cc}/${docId}/up/${n}`;
}

export function tradeFinalKey(cc: string, docId: string, n: number, ext: string): string {
  assertSegment(cc);
  assertSegment(docId);
  assertN(n);
  assertExt(ext);
  return `trade-docs/${cc}/${docId}/v1/${n}.${ext}`;
}

export interface R2TradeStoreDeps {
  client: { send(cmd: unknown): Promise<any> };
  bucket: string;
  presign?: typeof getSignedUrl;
}

export function createR2TradeStore(deps: R2TradeStoreDeps): TradeObjectStore {
  const bucketName = deps.bucket;
  const presignFn = deps.presign ?? getSignedUrl;

  const store: TradeObjectStore = {
    async presignUpload(i) {
      if (!ALLOWED_MIMES.has(i.mime)) throw new TradeAdapterError('STORE_ERROR');
      if (
        typeof i.sizeBytes !== 'number' ||
        !Number.isInteger(i.sizeBytes) ||
        i.sizeBytes < 1 ||
        i.sizeBytes > TRADE_LIMITS.maxFileBytes
      ) {
        throw new TradeAdapterError('STORE_ERROR');
      }

      const uploadPath = tradeUploadKey(i.cc, i.docId, i.n);
      const cmd = new PutObjectCommand({
        Bucket: bucketName,
        Key: uploadPath,
        ContentType: i.mime,
        ContentLength: i.sizeBytes,
      });

      try {
        const signedUrl = await presignFn(deps.client as any, cmd as any, {
          expiresIn: 300,
          signableHeaders: new Set(['content-type', 'content-length']),
        });
        return {
          url: signedUrl,
          key: uploadPath,
          headers: { 'Content-Type': i.mime },
          expiresInSec: 300,
        };
      } catch {
        throw new TradeAdapterError('STORE_ERROR');
      }
    },

    async head(targetPath: string) {
      try {
        const resp = await deps.client.send(
          new HeadObjectCommand({ Bucket: bucketName, Key: targetPath })
        );
        return {
          sizeBytes: typeof resp.ContentLength === 'number' ? resp.ContentLength : 0,
          contentType: resp.ContentType ?? null,
        };
      } catch (err: unknown) {
        if (
          err &&
          typeof err === 'object' &&
          ((err as { name?: string }).name === 'NotFound' ||
            (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404)
        ) {
          return null;
        }
        throw new TradeAdapterError('STORE_ERROR');
      }
    },

    async read(targetPath: string) {
      const info = await store.head(targetPath);
      if (!info || info.sizeBytes > TRADE_LIMITS.maxFileBytes) {
        throw new TradeAdapterError('STORE_ERROR');
      }

      try {
        const resp = await deps.client.send(
          new GetObjectCommand({ Bucket: bucketName, Key: targetPath })
        );
        return await resp.Body.transformToByteArray();
      } catch (err: unknown) {
        if (err instanceof TradeAdapterError) throw err;
        throw new TradeAdapterError('STORE_ERROR');
      }
    },

    async promote(i) {
      if (!UP_REGEX.test(i.uploadKey) || !FIN_REGEX.test(i.finalKey)) {
        throw new TradeAdapterError('STORE_ERROR');
      }

      const existingFinal = await store.head(i.finalKey);
      if (existingFinal !== null) throw new TradeAdapterError('STORE_ERROR');

      const existingUp = await store.head(i.uploadKey);
      if (existingUp === null) throw new TradeAdapterError('STORE_ERROR');

      try {
        await deps.client.send(
          new CopyObjectCommand({
            Bucket: bucketName,
            Key: i.finalKey,
            CopySource: encodeURI(`${bucketName}/${i.uploadKey}`),
          })
        );
      } catch {
        throw new TradeAdapterError('STORE_ERROR');
      }

      try {
        await deps.client.send(
          new DeleteObjectCommand({
            Bucket: bucketName,
            Key: i.uploadKey,
          })
        );
      } catch {
        throw new TradeAdapterError('STORE_ERROR');
      }
    },

    async remove(targetPath: string) {
      try {
        await deps.client.send(
          new DeleteObjectCommand({
            Bucket: bucketName,
            Key: targetPath,
          })
        );
      } catch {
        throw new TradeAdapterError('STORE_ERROR');
      }
    },
    async presignDownload(i: { key: string; mime: TradeMime }) {
      if (!FIN_REGEX.test(i.key)) throw new TradeAdapterError('STORE_ERROR');
      const cmd = new GetObjectCommand({ Bucket: bucketName, Key: i.key, ResponseContentType: i.mime, ResponseContentDisposition: 'inline' });
      try {
        const url = await presignFn(deps.client as any, cmd as any, { expiresIn: TRADE_LIMITS.presignExpiresSec });
        return { url, expiresInSec: 300 as const };
      } catch { throw new TradeAdapterError('STORE_ERROR'); }
    },
  };

  return store;
}

export function createDefaultTradeStore(): TradeObjectStore {
  const bucketEnv = (process.env.R2_TRADE_BUCKET || '').trim();
  if (!bucketEnv) {
    throw new TradeAdapterError('TRADE_STORAGE_NOT_CONFIGURED');
  }
  return createR2TradeStore({ client: r2Client, bucket: bucketEnv });
}
