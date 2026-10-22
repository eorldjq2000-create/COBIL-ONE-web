// Source: tradeAdapterTypes.ts:77 geminiInlineMaxBytes & tradeDocInput.ts:77
export const MAX_FILES = 20;
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
export const MAX_TOTAL_BYTES = 15_000_000;

export function allowedDocTypes(access: { sw: boolean; w?: boolean; v?: boolean }): ('AUTO' | 'BL' | 'INVOICE' | 'PACKING')[] {
  if (access.sw) return ['AUTO', 'BL', 'INVOICE', 'PACKING'];
  if (access.w) return ['BL', 'PACKING'];
  return [];
}

export function defaultDocType(access: { sw: boolean; w?: boolean; v?: boolean }): ('AUTO' | 'BL' | 'INVOICE' | 'PACKING') | null {
  const allowed = allowedDocTypes(access);
  return allowed.length > 0 ? allowed[0] : null;
}

export function canPickLc(access: { sw: boolean; w?: boolean; v?: boolean }): boolean {
  return Boolean(access.sw);
}

export type FileValidationResult =
  | { ok: true; code?: never; message?: never }
  | { ok: false; code: 'EMPTY' | 'TOO_MANY' | 'MIXED_PDF' | 'UNSUPPORTED' | 'FILE_TOO_LARGE' | 'TOTAL_TOO_LARGE'; message: string };

export function validateFiles(
  files: { name: string; type: string; size: number }[],
  t: (k: string) => string
): FileValidationResult {
  if (files.length === 0) {
    return { ok: false, code: 'EMPTY', message: t('파일을 선택하세요') };
  }
  if (files.length > MAX_FILES) {
    return { ok: false, code: 'TOO_MANY', message: t('사진은 최대 20장까지 올릴 수 있습니다') };
  }

  const allowedMimes = new Set(['application/pdf', 'image/png', 'image/jpeg']);
  for (const f of files) {
    if (!allowedMimes.has(f.type)) {
      return { ok: false, code: 'UNSUPPORTED', message: t('PDF·JPG·PNG 파일만 올릴 수 있습니다') };
    }
  }

  const hasPdf = files.some(f => f.type === 'application/pdf');
  if (hasPdf && files.length > 1) {
    return { ok: false, code: 'MIXED_PDF', message: t('PDF 는 한 개만 올릴 수 있습니다. 사진과 함께 올릴 수 없습니다') };
  }

  let totalBytes = 0;
  for (const f of files) {
    if (f.size < 1 || f.size > MAX_FILE_BYTES) {
      return { ok: false, code: 'FILE_TOO_LARGE', message: t('파일 하나는 20MB 까지입니다') };
    }
    totalBytes += f.size;
  }

  if (files.length > 1 && totalBytes > MAX_TOTAL_BYTES) {
    return { ok: false, code: 'TOTAL_TOO_LARGE', message: t('파일 합계는 15MB 까지입니다') };
  }

  return { ok: true };
}

export async function sha256Hex(buf: ArrayBuffer): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
}

export function buildCreateBody(input: {
  docType: string;
  files: { name: string; mime: string; sizeBytes: number; sha256: string }[];
  lcId: string | null;
}): string {
  const mappedFiles = input.files.map(f => ({
    name: f.name,
    mime: f.mime,
    size_bytes: f.sizeBytes,
    sha256: f.sha256,
  }));
  const obj: Record<string, unknown> = {
    doc_type: input.docType,
    files: mappedFiles,
  };
  if (input.lcId !== null) {
    obj.lc_id = input.lcId;
  }
  return JSON.stringify(obj);
}

export function newIdemKey(): string {
  return globalThis.crypto.randomUUID();
}

export type Signature = {
  docType: string;
  lcId: string | null;
  files: { name: string; size: number; lastModified: number }[];
};

export function shouldRenewKey(prev: Signature | null, next: Signature): boolean {
  if (!prev || prev.docType !== next.docType || prev.lcId !== next.lcId || prev.files.length !== next.files.length) return true;
  return prev.files.some((pf, i) => pf.name !== next.files[i].name || pf.size !== next.files[i].size || pf.lastModified !== next.files[i].lastModified);
}

export function makeSignature(docType: string, lcId: string | null, files: File[]): Signature {
  return { docType, lcId, files: files.map(f => ({ name: f.name, size: f.size, lastModified: f.lastModified })) };
}

export async function hashFilesForUpload(
  files: File[],
  isAlive: () => boolean
): Promise<{ name: string; mime: string; sizeBytes: number; sha256: string }[] | null> {
  const result = [];
  for (const f of files) {
    const buf = await f.arrayBuffer();
    if (!isAlive()) return null;
    const hex = await sha256Hex(buf);
    result.push({ name: f.name, mime: f.type, sizeBytes: f.size, sha256: hex });
  }
  return result;
}

export type UploadStep =
  | 'IDLE'
  | 'HASHING'
  | 'REGISTERING'
  | 'UPLOADING'
  | 'CHECKING'
  | 'READY'
  | 'EXTRACTING'
  | 'RETRYING'
  | 'DONE'
  | 'ERROR';

export function stepLabel(step: UploadStep, t: (k: string) => string): string {
  switch (step) {
    case 'HASHING': return t('파일 확인 중…');
    case 'REGISTERING': return t('서류 등록 중…');
    case 'UPLOADING': return t('올리는 중…');
    case 'CHECKING': return t('파일 검사 중…');
    case 'READY': return t('요금을 확인하고 읽기를 시작하세요');
    case 'EXTRACTING': return t('읽는 중…');
    case 'RETRYING': return t('의심 칸 다시 읽는 중…');
    default: return '';
  }
}

export function estimateText(res: { estimatedCoins: number; freeTrialLeft: number }, t: (k: string) => string): string {
  if (res.freeTrialLeft > 0) {
    return t('무료 체험 사용 (남은 {n}건)').replace('{n}', String(res.freeTrialLeft));
  }
  return t('{n}코인').replace('{n}', String(res.estimatedCoins));
}

export function canResumeRead(
  row: { status: string; doc_type: string },
  access: { sw: boolean; w: boolean }
): boolean {
  if (row.status !== 'UPLOADED') return false;
  if (row.doc_type === 'BL' || row.doc_type === 'PACKING') return Boolean(access.w);
  if (row.doc_type === 'INVOICE' || row.doc_type === 'AUTO') return Boolean(access.sw);
  return false;
}
