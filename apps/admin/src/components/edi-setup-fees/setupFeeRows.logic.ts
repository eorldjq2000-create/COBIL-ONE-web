import { FeeState } from '@/lib/ediSetupFeePolicy';
import { formatKstDate } from '@/lib/kst';

export const FEE_LABEL: Record<FeeState, string> = {
  UNBILLED: '미청구',
  BILLED: '청구함',
  PAID: '입금 확인',
};

export const PARTNER_STATUS_LABEL: Record<string, string> = {
  SETUP: '구축 중',
  TEST: '시험',
  LIVE: '운영',
  PAUSED: '일시 중지',
};

export interface RowActionState {
  next: { state: FeeState; label: string } | null;
  rollback: { state: FeeState; label: '되돌리기'; enabled: boolean; reason?: string } | null;
}

export function actionsForRow(row: { status: string; setup_fee: { state: FeeState } }): RowActionState {
  const currentState = row?.setup_fee?.state;
  if (currentState === 'UNBILLED') {
    return {
      next: { state: 'BILLED', label: '청구함' },
      rollback: null,
    };
  }
  if (currentState === 'BILLED') {
    return {
      next: { state: 'PAID', label: '입금 확인' },
      rollback: { state: 'UNBILLED', label: '되돌리기', enabled: true },
    };
  }
  if (currentState === 'PAID') {
    if (row.status === 'LIVE') {
      return {
        next: null,
        rollback: {
          state: 'BILLED',
          label: '되돌리기',
          enabled: false,
          reason: '운영 중인 거래처는 되돌릴 수 없습니다',
        },
      };
    }
    return {
      next: null,
      rollback: { state: 'BILLED', label: '되돌리기', enabled: true },
    };
  }

  return { next: null, rollback: null };
}

export function validateReasonText(text: string): { valid: boolean; error?: string } {
  if (typeof text !== 'string') {
    return { valid: false, error: '되돌리기 사유(1~200자)를 입력하세요' };
  }
  const trimmed = text.trim();
  if (trimmed.length < 1 || trimmed.length > 200) {
    return { valid: false, error: '되돌리기 사유(1~200자)를 입력하세요' };
  }
  return { valid: true };
}

export function validateNoteText(text: string): { valid: boolean; error?: string } {
  if (typeof text !== 'string') {
    return { valid: false, error: '메모는 200자 이하로 입력하세요' };
  }
  const trimmed = text.trim();
  if (trimmed.length > 200) {
    return { valid: false, error: '메모는 200자 이하로 입력하세요' };
  }
  return { valid: true };
}

export function errorTextFor(code: string): string {
  switch (code) {
    case 'AUTH_FORBIDDEN':
      return '최고 관리자만 바꿀 수 있습니다';
    case 'INVALID_FEE_TRANSITION':
      return '이 순서로는 바꿀 수 없습니다(미청구 → 청구함 → 입금 확인)';
    case 'PARTNER_LIVE':
      return '운영 중인 거래처는 되돌릴 수 없습니다';
    case 'REASON_REQUIRED':
      return '되돌리기 사유(1~200자)를 입력하세요';
    case 'PARTNER_NOT_FOUND':
      return '거래처를 찾을 수 없습니다';
    case 'RATE_LIMIT_EXCEEDED':
      return '잠시 뒤 다시 시도하세요';
    default:
      return '처리하지 못했습니다';
  }
}

export function parseServerError(message: string): { code: string; detail: string } {
  if (typeof message !== 'string' || !message.includes(':')) {
    return { code: '', detail: message || '' };
  }
  const colonIdx = message.indexOf(':');
  const prefix = message.slice(0, colonIdx).trim();
  const detail = message.slice(colonIdx + 1).trim();
  if (/^[A-Z0-9_]+$/.test(prefix)) {
    return { code: prefix, detail };
  }
  return { code: '', detail: message };
}

export function formatChangedAt(ms: number | null): string {
  if (ms === null || ms === undefined) return '—';
  const formatted = formatKstDate(ms);
  return formatted || '—';
}
