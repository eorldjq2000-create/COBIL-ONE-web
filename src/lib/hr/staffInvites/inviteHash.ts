/**
 * URL 해시(#invite=CODE)에서 초대 코드를 안전하게 추출
 * 허용 형식: 영대문자, 숫자, 하이픈 12~14자 (예: XXXX-XXXX-XXXX 또는 12자)
 */
export function readInviteFromHash(hash: string): string | null {
  if (!hash || typeof hash !== 'string') return null;
  const clean = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!clean.startsWith('invite=')) return null;

  const rawValue = clean.slice('invite='.length).trim();
  if (!/^[A-Za-z0-9-]{12,14}$/.test(rawValue)) {
    return null;
  }

  return rawValue.toUpperCase();
}
