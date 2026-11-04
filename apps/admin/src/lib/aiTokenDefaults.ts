export const DEFAULT_AI_TOKEN_BALANCE = 10000;

/**
 * 기업 문서 데이터에서 현재 AI 토큰 잔액을 추출합니다.
 * 필드가 유한한 숫자면 그 값을 반환하고, 없거나 유효한 숫자가 아니면 기본값(10000)을 반환합니다.
 */
export function currentAiTokenBalance(data: Record<string, any> | null | undefined): number {
  const val = data?.ai_token_balance;
  if (typeof val === 'number' && Number.isFinite(val)) {
    return val;
  }
  return DEFAULT_AI_TOKEN_BALANCE;
}
