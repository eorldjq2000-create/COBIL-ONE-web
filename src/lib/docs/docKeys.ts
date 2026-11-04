import { ALLOWED_EXTS } from './docConstants';

export class DocKeyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DocKeyError';
  }
}

export function assertSegment(seg: string): void {
  if (typeof seg !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(seg)) {
    throw new DocKeyError(`Invalid key segment: '${seg}'`);
  }
  if (seg.includes('..') || seg.includes('/') || seg.includes('\\')) {
    throw new DocKeyError(`Path traversal attempt in segment: '${seg}'`);
  }
}

export function assertVersion(n: number): void {
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 10000) {
    throw new DocKeyError(`Invalid version number: ${n}`);
  }
}

export function normalizeExt(ext: string): string {
  const clean = (ext || '').replace(/^\./, '').toLowerCase().trim();
  if (clean === 'jpeg') return 'jpg';
  return clean;
}

export function assertExt(ext: string): string {
  const norm = normalizeExt(ext);
  if (!ALLOWED_EXTS.has(norm)) {
    throw new DocKeyError(`Unsupported extension: '${ext}'`);
  }
  return norm;
}

export function docVersionKey(
  cc: string,
  docId: string,
  version: number,
  ext: string
): string {
  assertSegment(cc);
  assertSegment(docId);
  assertVersion(version);
  const safeExt = assertExt(ext);
  return `docs/${cc}/${docId}/v${version}.${safeExt}`;
}
