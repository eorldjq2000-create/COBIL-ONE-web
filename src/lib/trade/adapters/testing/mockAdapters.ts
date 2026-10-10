import {
  TRADE_LIMITS,
  TradeAdapterError,
  TradeDocType,
  TradeExtractor,
  TradeExtractResult,
  TradeFile,
  TradeMime,
  TradeObjectStore,
  FieldRetryExtractor,
} from '../tradeAdapterTypes';
import { tradeUploadKey } from '../tradeObjectStore';

const UP_REGEX = /^trade-docs\/[A-Za-z0-9_-]{1,64}\/[A-Za-z0-9_-]{1,64}\/up\/([0-9]|1[0-9])$/;
const FIN_REGEX = /^trade-docs\/[A-Za-z0-9_-]{1,64}\/[A-Za-z0-9_-]{1,64}\/v1\/([0-9]|1[0-9])\.(pdf|png|jpg)$/;
const ALLOWED_MIMES = new Set(['application/pdf', 'image/png', 'image/jpeg']);

export function createMockExtractor(script: {
  extract?: Record<string, TradeExtractResult | TradeAdapterError>;
  classify?: TradeDocType | 'UNKNOWN' | TradeAdapterError;
}): TradeExtractor & { calls: unknown[] } {
  const calls: unknown[] = [];

  return {
    calls,
    async extract(i: { files: TradeFile[]; docType: TradeDocType }): Promise<TradeExtractResult> {
      calls.push({ method: 'extract', input: i });
      const scripted = script.extract?.[i.docType];
      if (!scripted) {
        throw new TradeAdapterError('EXTRACT_FAILED');
      }
      if (scripted instanceof TradeAdapterError) {
        throw scripted;
      }
      return scripted;
    },

    async classify(i: { files: TradeFile[] }): Promise<TradeDocType | 'UNKNOWN'> {
      calls.push({ method: 'classify', input: i });
      const scripted = script.classify;
      if (!scripted) {
        throw new TradeAdapterError('EXTRACT_FAILED');
      }
      if (scripted instanceof TradeAdapterError) {
        throw scripted;
      }
      return scripted;
    },
  };
}

export function createMockRetry(
  script: Record<string, Record<string, { value: unknown }> | TradeAdapterError>
): FieldRetryExtractor & { calls: unknown[] } {
  const calls: unknown[] = [];

  return {
    calls,
    async retry(i: {
      file: TradeFile;
      docType: TradeDocType;
      fieldNames: string[];
    }): Promise<{ fields: Record<string, { value: unknown }> }> {
      calls.push({ method: 'retry', input: i });
      const scriptLookup = `${i.docType}:${i.fieldNames.join(',')}`;
      const scripted = script[scriptLookup];
      if (!scripted) {
        throw new TradeAdapterError('EXTRACT_FAILED');
      }
      if (scripted instanceof TradeAdapterError) {
        throw scripted;
      }
      return { fields: scripted };
    },
  };
}

export function createMemoryTradeStore(): TradeObjectStore & {
  putForTest(targetPath: string, bytes: Uint8Array, contentType: string): void;
  keys(): string[];
} {
  const storage = new Map<string, { bytes: Uint8Array; contentType: string }>();

  return {
    putForTest(targetPath: string, bytes: Uint8Array, contentType: string) {
      storage.set(targetPath, { bytes, contentType });
    },

    keys() {
      return Array.from(storage.keys());
    },

    async presignUpload(i: {
      cc: string;
      docId: string;
      n: number;
      mime: TradeMime;
      sizeBytes: number;
    }) {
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
      return {
        url: `memory://bucket/${uploadPath}`,
        key: uploadPath,
        headers: { 'Content-Type': i.mime },
        expiresInSec: 300,
      };
    },

    async head(targetPath: string) {
      const item = storage.get(targetPath);
      if (!item) return null;
      return {
        sizeBytes: item.bytes.length,
        contentType: item.contentType,
      };
    },

    async read(targetPath: string) {
      const item = storage.get(targetPath);
      if (!item) throw new TradeAdapterError('STORE_ERROR');
      return item.bytes;
    },

    async promote(i: { uploadKey: string; finalKey: string }) {
      if (!UP_REGEX.test(i.uploadKey) || !FIN_REGEX.test(i.finalKey)) {
        throw new TradeAdapterError('STORE_ERROR');
      }
      if (storage.has(i.finalKey)) throw new TradeAdapterError('STORE_ERROR');
      const item = storage.get(i.uploadKey);
      if (!item) throw new TradeAdapterError('STORE_ERROR');

      storage.set(i.finalKey, item);
      storage.delete(i.uploadKey);
    },

    async remove(targetPath: string) {
      storage.delete(targetPath);
    },
    async presignDownload(i: { key: string; mime: TradeMime }) {
      if (!FIN_REGEX.test(i.key)) throw new TradeAdapterError('STORE_ERROR');
      return {
        url: `memory://bucket/${i.key}?dl=1`,
        expiresInSec: 300 as const,
      };
    },
  };
}
