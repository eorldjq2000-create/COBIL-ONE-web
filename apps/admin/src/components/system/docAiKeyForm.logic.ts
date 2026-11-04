import {
  DOC_AI_KEY_FIELD,
  DOC_AI_PREV_FIELD,
  validateDocAiKey,
} from '@/lib/docAiConfigPolicy';

export function parseAdminErrorCode(json: unknown): string | undefined {
  if (!json || typeof json !== 'object') {
    return undefined;
  }
  const err = (json as Record<string, unknown>).error;
  if (typeof err !== 'string') {
    return undefined;
  }
  const match = err.match(/^([A-Z][A-Z_]+)/);
  return match ? match[1] : undefined;
}

export function docAiErrorText(code: string | undefined): string {
  switch (code) {
    case 'INVALID_DOC_AI_KEY':
      return '키 형식이 올바르지 않습니다(20~256자, 공백·줄바꿈 없음)';
    case 'PREVIOUS_KEY_STILL_IN_USE':
      return '이전 키가 아직 남아 있습니다. 모든 회사가 다시 색인된 뒤 [이전 키 폐기]를 먼저 하세요';
    case 'PREVIOUS_KEY_IN_USE':
      return '이전 키로 만든 문서 저장소가 남아 있어 폐기할 수 없습니다';
    case 'AUTH_FORBIDDEN':
      return '최고관리자만 바꿀 수 있습니다';
    case 'RATE_LIMIT_EXCEEDED':
      return '요청이 너무 많습니다. 잠시 후 다시 시도하세요';
    case 'INVALID_REQUEST':
    case 'INVALID_JSON':
      return '요청을 처리하지 못했습니다';
    default:
      return '처리 중 오류가 발생했습니다';
  }
}

export interface CanSubmitKeyParams {
  isSuperAdmin: boolean;
  input: string;
  busy: boolean;
}

export function canSubmitKey({ isSuperAdmin, input, busy }: CanSubmitKeyParams): boolean {
  if (!isSuperAdmin || busy) {
    return false;
  }
  const result = validateDocAiKey(input);
  return result.ok === true;
}

export function statusFromMasked(data: unknown): { hasKey: boolean; hasPrev: boolean } {
  if (!data || typeof data !== 'object') {
    return { hasKey: false, hasPrev: false };
  }
  const obj = data as Record<string, unknown>;
  const keyObj = obj[DOC_AI_KEY_FIELD];
  const prevObj = obj[DOC_AI_PREV_FIELD];

  const hasKey =
    typeof keyObj === 'object' &&
    keyObj !== null &&
    (keyObj as Record<string, unknown>).__masked === true &&
    (keyObj as Record<string, unknown>).hasValue === true;

  const hasPrev =
    typeof prevObj === 'object' &&
    prevObj !== null &&
    (prevObj as Record<string, unknown>).__masked === true &&
    (prevObj as Record<string, unknown>).hasValue === true;

  return { hasKey, hasPrev };
}

export function enableConfirmText(): string {
  return '변호사 검토와 50질의 평가를 통과한 뒤에만 켜세요. 켜면 설정에서 동의한 모든 시범 회사 사용자가 문서 AI 를 쓸 수 있습니다.';
}
