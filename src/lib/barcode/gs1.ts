/**
 * GS1 및 GTIN 바코드 처리 순수 유틸리티
 */

export interface NormalizedScan {
  kind: 'EMPTY' | 'OK';
  value?: string;
  text?: string;
  code?: string;
  raw?: string;
}

export interface Gs1ParseResult {
  gtin?: string;
  lot?: string;
  serial?: string;
  unparsed?: boolean;
  raw?: string;
}

const AIM_PREFIXES = [']C1', ']E0', ']Q1', ']d2'] as const;

export function normalizeScan(raw: unknown): NormalizedScan {
  if (typeof raw !== 'string') return { kind: 'EMPTY' };
  let cleaned = raw.replace(/[\x00-\x1F\x7F]/g, '').trim();

  for (const prefix of AIM_PREFIXES) {
    if (cleaned.startsWith(prefix)) {
      cleaned = cleaned.slice(prefix.length).trim();
      break;
    }
  }

  if (cleaned.length === 0) return { kind: 'EMPTY' };
  return { kind: 'OK', value: cleaned, text: cleaned, code: cleaned, raw };
}

export function gtinCheckDigit(body: string): number {
  if (typeof body !== 'string' || !/^\d+$/.test(body) || body.length === 0) return -1;
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    const digit = Number(body[body.length - 1 - i]);
    sum += digit * (i % 2 === 0 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10;
}

export function isValidGtin(code: string): boolean {
  if (typeof code !== 'string') return false;
  if (!/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(code)) return false;
  const body = code.slice(0, -1);
  const checkDigit = Number(code.slice(-1));
  return gtinCheckDigit(body) === checkDigit;
}

export function parseGs1(code: string): Gs1ParseResult {
  if (typeof code !== 'string' || code.trim().length === 0) {
    return { unparsed: true, raw: String(code ?? '') };
  }
  const trimmed = code.trim();
  const result: Gs1ParseResult = { raw: trimmed };

  try {
    if (trimmed.includes('(') && trimmed.includes(')')) {
      const regex = /\((\d+)\)([^()]*)/g;
      let m: RegExpExecArray | null;
      let count = 0;
      let err = false;
      while ((m = regex.exec(trimmed)) !== null) {
        count++;
        const [ai, val] = [m[1], m[2]];
        if (ai === '01') {
          if (/^\d{14}$/.test(val)) result.gtin = val;
          else err = true;
        } else if (ai === '10' && val.length > 0 && val.length <= 20) {
          result.lot = val;
        } else if (ai === '21' && val.length > 0 && val.length <= 20) {
          result.serial = val;
        } else {
          err = true;
        }
      }
      if (count === 0 || err) result.unparsed = true;
      return result;
    }

    if (trimmed.startsWith('01') && trimmed.length >= 16) {
      const gtinPart = trimmed.slice(2, 16);
      if (/^\d{14}$/.test(gtinPart)) {
        result.gtin = gtinPart;
        let rest = trimmed.slice(16);
        while (rest.length > 0) {
          if (rest.startsWith('10')) {
            const next = rest.slice(2);
            const idx = next.indexOf('21');
            const lot = idx >= 0 ? next.slice(0, idx) : next;
            if (lot.length > 0 && lot.length <= 20) {
              result.lot = lot;
              rest = idx >= 0 ? next.slice(idx) : '';
            } else { result.unparsed = true; break; }
          } else if (rest.startsWith('21')) {
            const serial = rest.slice(2);
            if (serial.length > 0 && serial.length <= 20) {
              result.serial = serial;
              rest = '';
            } else { result.unparsed = true; break; }
          } else { result.unparsed = true; break; }
        }
        return result;
      }
    }
    result.unparsed = true;
    return result;
  } catch {
    result.unparsed = true;
    return result;
  }
}

export function skuCandidates(parsed: Gs1ParseResult | string): string[] {
  const candidates: string[] = [];
  let gtin: string | undefined;
  let raw: string | undefined;

  if (typeof parsed === 'string') {
    raw = parsed.trim();
    const parseRes = parseGs1(raw);
    gtin = parseRes.gtin ?? (isValidGtin(raw) ? raw : undefined);
  } else {
    gtin = parsed.gtin;
    raw = parsed.raw ?? parsed.gtin;
  }

  if (raw && raw.length > 0) candidates.push(raw);
  if (gtin && /^\d{14}$/.test(gtin)) {
    if (!candidates.includes(gtin)) candidates.push(gtin);
    if (gtin.startsWith('0')) candidates.push(gtin.slice(1));
    if (gtin.startsWith('00')) candidates.push(gtin.slice(2));
    if (gtin.startsWith('000000')) candidates.push(gtin.slice(6));
  }

  return Array.from(new Set(candidates.filter(Boolean))).slice(0, 4);
}
