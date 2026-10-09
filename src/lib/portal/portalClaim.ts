/**
 * 포털 토큰 클레임 판정 함수 (설계 §2-2)
 * 토큰 decoded 객체에 `portal` 키가 존재하기만 하면 true (값 무관).
 * 내부 토큰은 portal 키를 가질 수 없음.
 */
export function isPortalClaim(decoded: unknown): boolean {
  return decoded !== null && typeof decoded === 'object' && 'portal' in decoded;
}
