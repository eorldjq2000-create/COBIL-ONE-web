import { createHash } from 'node:crypto';
import { TradeDocTypeInput, TradeDocError } from './tradeDocModel';
import { TradeMime, TRADE_LIMITS } from './adapters/tradeAdapterTypes';

export interface CreateInput {
  doc_type: TradeDocTypeInput;
  files: {
    name: string;
    mime: TradeMime;
    size_bytes: number;
    sha256: string;
  }[];
  shipment_id: string | null;
  lc_id: string | null;
}

const SHA256_HEX_REGEX = /^[0-9a-f]{64}$/;
const SHIPMENT_ID_REGEX = /^[A-Za-z0-9_-]{1,128}$/;
const LC_ID_REGEX = /^[A-Za-z0-9_.~!*'()%-]{1,200}$/;

export function parseCreateInput(body: unknown): CreateInput {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new TradeDocError('INVALID_INPUT');
  }

  const raw = body as Record<string, unknown>;

  const docType = raw.doc_type;
  if (docType !== 'BL' && docType !== 'INVOICE' && docType !== 'PACKING' && docType !== 'AUTO') {
    throw new TradeDocError('INVALID_INPUT');
  }

  const rawFiles = raw.files;
  if (!Array.isArray(rawFiles) || rawFiles.length === 0) {
    throw new TradeDocError('INVALID_INPUT');
  }
  if (rawFiles.length > TRADE_LIMITS.maxFiles) {
    throw new TradeDocError('TOO_MANY_FILES');
  }

  const parsedFiles: CreateInput['files'] = [];
  let totalBytes = 0;
  let hasPdf = false;

  for (const item of rawFiles) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new TradeDocError('INVALID_INPUT');
    }
    const f = item as Record<string, unknown>;

    if (typeof f.name !== 'string' || f.name.length < 1 || f.name.length > 255) {
      throw new TradeDocError('INVALID_INPUT');
    }

    const mime = f.mime;
    if (mime !== 'application/pdf' && mime !== 'image/png' && mime !== 'image/jpeg') {
      throw new TradeDocError('UNSUPPORTED_TYPE');
    }

    if (typeof f.size_bytes !== 'number' || !Number.isInteger(f.size_bytes) || f.size_bytes < 1) {
      throw new TradeDocError('INVALID_INPUT');
    }

    if (typeof f.sha256 !== 'string' || !SHA256_HEX_REGEX.test(f.sha256)) {
      throw new TradeDocError('INVALID_INPUT');
    }

    if (mime === 'application/pdf') {
      hasPdf = true;
    }
    totalBytes += f.size_bytes;

    parsedFiles.push({
      name: f.name,
      mime,
      size_bytes: f.size_bytes,
      sha256: f.sha256,
    });
  }

  if (parsedFiles.length > 1 && hasPdf) {
    throw new TradeDocError('UNSUPPORTED_TYPE');
  }

  if (totalBytes > TRADE_LIMITS.geminiInlineMaxBytes) {
    throw new TradeDocError('FILE_TOO_LARGE');
  }

  for (const f of parsedFiles) {
    if (f.size_bytes > TRADE_LIMITS.maxFileBytes) {
      throw new TradeDocError('FILE_TOO_LARGE');
    }
  }

  let shipmentId: string | null = null;
  if (raw.shipment_id !== undefined && raw.shipment_id !== null) {
    if (typeof raw.shipment_id !== 'string' || !SHIPMENT_ID_REGEX.test(raw.shipment_id)) {
      throw new TradeDocError('INVALID_INPUT');
    }
    shipmentId = raw.shipment_id;
  }

  let lcId: string | null = null;
  if (raw.lc_id !== undefined && raw.lc_id !== null) {
    if (typeof raw.lc_id !== 'string' || !LC_ID_REGEX.test(raw.lc_id)) {
      throw new TradeDocError('INVALID_INPUT');
    }
    lcId = raw.lc_id;
  }

  return {
    doc_type: docType,
    files: parsedFiles,
    shipment_id: shipmentId,
    lc_id: lcId,
  };
}

export function createRequestHash(input: CreateInput): string {
  const canonical = {
    doc_type: input.doc_type,
    files: input.files.map((f) => ({
      name: f.name,
      mime: f.mime,
      size_bytes: f.size_bytes,
      sha256: f.sha256,
    })),
    shipment_id: input.shipment_id,
    lc_id: input.lc_id,
  };
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}
