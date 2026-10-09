import { toHalfWidth, validateBusinessRegNoChecksum } from '@/lib/hr/insurance/profileSchema';
import { containsResidentNumber } from '@/services/hr/insurance/insuranceValidation';

export type ValidateBizNoResult =
  | { ok: true; bizNo: string }
  | { ok: false; reason: 'INVALID_TYPE' | 'RESIDENT_NUMBER_NOT_ALLOWED' | 'INVALID_LENGTH' | 'INVALID_FORMAT' | 'CHECKSUM_FAILED' };

export type NormalizeApprovalNoResult =
  | { ok: true; approvalNo: string; compact: string }
  | { ok: false; reason: 'INVALID_TYPE' | 'INVALID_LENGTH' | 'INVALID_FORMAT' };

/**
 * 사업자등록번호 정규화 및 검증 순수 함수
 * - 전각·하이픈·공백 정규화
 * - 13자리 주민등록번호 형태 거부
 * - 더미 번호(1234567890 및 동일 숫자 10개) 명시 거부 (D 반영)
 * - 10자리 검증식(체크섬) 검증
 */
export function validateBizNo(raw: unknown): ValidateBizNoResult {
  if (typeof raw !== 'string') {
    return { ok: false, reason: 'INVALID_TYPE' };
  }

  // 1. 주민등록번호 13자리 검출 (원본 및 공백 제거본 검사)
  if (containsResidentNumber(raw) || /\b\d{13}\b/.test(raw.replace(/[-\s]/g, ''))) {
    return { ok: false, reason: 'RESIDENT_NUMBER_NOT_ALLOWED' };
  }

  // 2. 전각 변환 및 공백/하이픈 제거
  const half = toHalfWidth(raw);
  const clean = half.replace(/[\s-]/g, '');

  if (clean.length === 13) {
    return { ok: false, reason: 'RESIDENT_NUMBER_NOT_ALLOWED' };
  }

  if (clean.length !== 10) {
    return { ok: false, reason: 'INVALID_LENGTH' };
  }

  if (!/^\d{10}$/.test(clean)) {
    return { ok: false, reason: 'INVALID_FORMAT' };
  }

  // 3. 더미 번호 명시 거부 (1234567890 및 동일 숫자 10개)
  if (clean === '1234567890' || /^(\d)\1{9}$/.test(clean)) {
    return { ok: false, reason: 'INVALID_FORMAT' };
  }

  if (!validateBusinessRegNoChecksum(clean)) {
    return { ok: false, reason: 'CHECKSUM_FAILED' };
  }

  return { ok: true, bizNo: clean };
}

/**
 * 국세청 승인번호 정규화 순수 함수
 * - YYYYMMDD-41000000-12345678 형식 (숫자 24자리 + 하이픈)
 * - 공백 제거, 23자리/영문 거부
 */
export function normalizeApprovalNo(raw: unknown): NormalizeApprovalNoResult {
  if (typeof raw !== 'string') {
    return { ok: false, reason: 'INVALID_TYPE' };
  }

  const clean = raw.replace(/\s/g, '');
  const compact = clean.replace(/-/g, '');

  if (/[^0-9]/.test(compact)) {
    return { ok: false, reason: 'INVALID_FORMAT' };
  }

  if (compact.length !== 24) {
    return { ok: false, reason: 'INVALID_LENGTH' };
  }

  if (clean.includes('-') && !/^\d{8}-\d{8}-\d{8}$/.test(clean)) {
    return { ok: false, reason: 'INVALID_FORMAT' };
  }

  const formatted = `${compact.slice(0, 8)}-${compact.slice(8, 16)}-${compact.slice(16, 24)}`;

  return {
    ok: true,
    approvalNo: formatted,
    compact,
  };
}
