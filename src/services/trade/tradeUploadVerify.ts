import { createHash } from 'node:crypto';
import { TradeMime, TradeObjectStore } from '@/lib/trade/adapters/tradeAdapterTypes';
import { tradeFinalKey } from '@/lib/trade/adapters/tradeObjectStore';
import { checkUploadSafety } from '@/lib/trade/uploadSafety';
import { TradeDocError } from '@/lib/trade/tradeDocModel';

export interface DocFile {
  upload_key: string;
  r2_key: string | null;
  mime: TradeMime;
  size_bytes: number;
  pages: number | null;
  sha256: string;
}

export async function verifyAndPromoteFiles(
  store: TradeObjectStore,
  cc: string,
  docId: string,
  files: DocFile[]
): Promise<{ files: DocFile[]; pageCount: number }> {
  const verifiedList: { kind: 'pdf' | 'png' | 'jpeg'; pageCount: number }[] = [];

  for (let n = 0; n < files.length; n++) {
    const file = files[n];
    let info;
    try {
      info = await store.head(file.upload_key);
    } catch {
      throw new TradeDocError('STORE_ERROR');
    }

    if (!info) {
      throw new TradeDocError('UPLOAD_MISSING');
    }
    if (info.sizeBytes !== file.size_bytes) {
      throw new TradeDocError('SIZE_MISMATCH');
    }
    if (info.contentType !== file.mime) {
      throw new TradeDocError('TYPE_MISMATCH');
    }

    let bytes: Uint8Array;
    try {
      bytes = await store.read(file.upload_key);
    } catch {
      throw new TradeDocError('STORE_ERROR');
    }

    const safety = await checkUploadSafety({ bytes, declaredMime: file.mime });
    if (!safety.ok) {
      throw new TradeDocError(safety.code);
    }

    const computedHash = createHash('sha256').update(bytes).digest('hex');
    if (computedHash !== file.sha256) {
      throw new TradeDocError('HASH_MISMATCH');
    }

    verifiedList.push({ kind: safety.kind, pageCount: safety.pageCount });
  }

  const promotedFiles: DocFile[] = [];
  let totalPageCount = 0;

  for (let n = 0; n < files.length; n++) {
    const file = files[n];
    const { kind, pageCount } = verifiedList[n];
    const ext = kind === 'pdf' ? 'pdf' : kind === 'png' ? 'png' : 'jpg';
    const finalKey = tradeFinalKey(cc, docId, n, ext);

    try {
      await store.promote({ uploadKey: file.upload_key, finalKey });
    } catch {
      throw new TradeDocError('STORE_ERROR');
    }

    let copiedBytes: Uint8Array;
    try {
      copiedBytes = await store.read(finalKey);
    } catch {
      throw new TradeDocError('STORE_ERROR');
    }

    const rehash = createHash('sha256').update(copiedBytes).digest('hex');
    if (rehash !== file.sha256) {
      throw new TradeDocError('HASH_MISMATCH');
    }

    promotedFiles.push({
      ...file,
      r2_key: finalKey,
      pages: pageCount,
    });
    totalPageCount += pageCount;
  }

  return { files: promotedFiles, pageCount: totalPageCount };
}
