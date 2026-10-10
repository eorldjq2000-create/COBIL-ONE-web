export type TradeAdapterErrorCode =
  | 'EXTRACT_FAILED'
  | 'TIMEOUT'
  | 'EMPTY'
  | 'RETRY_FAILED'
  | 'STORE_ERROR'
  | 'NOT_CONFIGURED'
  | 'TRADE_STORAGE_NOT_CONFIGURED';

export class TradeAdapterError extends Error {
  readonly code: TradeAdapterErrorCode;

  constructor(code: TradeAdapterErrorCode) {
    super(code);
    this.name = 'TradeAdapterError';
    this.code = code;
  }
}

export type TradeDocType = 'BL' | 'INVOICE' | 'PACKING';
export type TradeMime = 'application/pdf' | 'image/png' | 'image/jpeg';

export interface TradeFile {
  bytes: Uint8Array;
  mime: TradeMime;
}

export interface ExtractedField {
  value: unknown;
  evidence_text?: string;
  page?: number;
}

export interface TradeExtractResult {
  fields: Record<string, ExtractedField>;
  page_count?: number;
  model_version: string;
}

export interface TradeExtractor {
  extract(i: { files: TradeFile[]; docType: TradeDocType }): Promise<TradeExtractResult>;
  classify(i: { files: TradeFile[] }): Promise<TradeDocType | 'UNKNOWN'>;
}

export interface FieldRetryExtractor {
  retry(i: {
    file: TradeFile;
    docType: TradeDocType;
    fieldNames: string[];
  }): Promise<{ fields: Record<string, { value: unknown }> }>;
}

export interface TradeObjectStore {
  presignUpload(i: {
    cc: string;
    docId: string;
    n: number;
    mime: TradeMime;
    sizeBytes: number;
  }): Promise<{
    url: string;
    key: string;
    headers: { 'Content-Type': TradeMime };
    expiresInSec: 300;
  }>;
  head(key: string): Promise<{ sizeBytes: number; contentType: string | null } | null>;
  read(key: string): Promise<Uint8Array>;
  promote(i: { uploadKey: string; finalKey: string }): Promise<void>;
  remove(key: string): Promise<void>;
  presignDownload(i: { key: string; mime: TradeMime }): Promise<{ url: string; expiresInSec: 300 }>;
}

export const TRADE_LIMITS = {
  maxFiles: 20,
  maxFileBytes: 20 * 1024 * 1024,
  // ponytail: 실측 뒤 조정, 넘으면 Files API
  geminiInlineMaxBytes: 15_000_000,
  extractTimeoutMs: 25_000,
  classifyTimeoutMs: 15_000,
  retryTimeoutMs: 25_000,
  presignExpiresSec: 300,
  evidenceMaxChars: 120,
} as const;
