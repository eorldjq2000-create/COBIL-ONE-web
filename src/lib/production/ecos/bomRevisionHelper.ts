import { toKstDateString } from '@/lib/kst';

export function getNextRevision(currentRev?: string | null): string {
  if (!currentRev || typeof currentRev !== 'string') {
    return 'A';
  }
  const clean = currentRev.trim().toUpperCase();
  if (!clean || !/^[A-Z]+$/.test(clean)) {
    return 'A';
  }

  const chars = clean.split('');
  let i = chars.length - 1;
  while (i >= 0) {
    if (chars[i] !== 'Z') {
      chars[i] = String.fromCharCode(chars[i].charCodeAt(0) + 1);
      return chars.join('');
    }
    chars[i] = 'A';
    i--;
  }
  return 'A' + chars.join('');
}

export function pinProductionOrderBomRev(params: {
  bom?: { current_rev?: string | null } | null;
  explicitRev?: string | null;
}): string {
  if (params.explicitRev && typeof params.explicitRev === 'string' && params.explicitRev.trim().length > 0) {
    return params.explicitRev.trim().toUpperCase();
  }
  if (params.bom?.current_rev && typeof params.bom.current_rev === 'string' && params.bom.current_rev.trim().length > 0) {
    return params.bom.current_rev.trim().toUpperCase();
  }
  return 'A';
}

export function formatEcoNumber(sequence: number, asOfDate?: Date): string {
  const yyyymm = toKstDateString(asOfDate || new Date()).slice(0, 7).replace('-', '');
  const seqStr = String(Math.max(1, sequence)).padStart(4, '0');
  return `ECO-${yyyymm}-${seqStr}`;
}

export function isEffectiveDateReached(effectiveDateKst: string, asOfDateKst?: string): boolean {
  if (!effectiveDateKst) return false;
  const currentKst = asOfDateKst || toKstDateString();
  return currentKst >= effectiveDateKst;
}
