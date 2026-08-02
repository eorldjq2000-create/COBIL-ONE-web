/**
 * OCR Soft Sanitizer & PII Masking Utility
 */

export interface SanitizedOcrResult {
  amount: number | null; // 파싱 실패 시 0 대신 null 반환 -> UI에서 Highlight 처리
  date: string | null;   // YYYY-MM-DD 포맷 규격화
  bizNo: string | null;  // 123-45-67890 규격화
  isHighLightRequired: boolean; // 시각적 피드백 필요 여부
  rawText?: string;
}

export function cleanAmount(val: any): { amount: number | null; isHighLight: boolean } {
  if (val === null || val === undefined || val === '') {
    return { amount: null, isHighLight: true };
  }
  if (typeof val === 'number') {
    return { amount: isNaN(val) ? null : val, isHighLight: isNaN(val) };
  }
  const cleaned = String(val).replace(/[^0-9.-]/g, '');
  const parsed = parseFloat(cleaned);
  if (isNaN(parsed)) {
    return { amount: null, isHighLight: true };
  }
  return { amount: parsed, isHighLight: false };
}

export function normalizeDate(val: any): string | null {
  if (!val) return null;
  const str = String(val).trim();
  const match = str.match(/(\d{4})[./-]?\s*(\d{1,2})[./-]?\s*(\d{1,2})/);
  if (match) {
    const yyyy = match[1];
    const mm = match[2].padStart(2, '0');
    const dd = match[3].padStart(2, '0');
    return ${yyyy}--;
  }
  return null;
}

export function cleanBizNo(val: any): string | null {
  if (!val) return null;
  const cleaned = String(val).replace(/[^0-9]/g, '');
  if (cleaned.length === 10) {
    return ${cleaned.slice(0, 3)}--;
  }
  return null;
}

export function maskPII(val: string): string {
  if (!val) return '';
  // 주민등록번호 마스킹 (900101-1234567 -> 900101-1******)
  return val.replace(/(\d{6}-?)[1-4]\d{6}/g, '******');
}
