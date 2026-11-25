let current: { id: string; code: string | null } | null = null;

/** 로그인 상태 훅만 부른다. 화면 코드는 부르지 마라. */
export function setRequestCompany(next: { id: string; code: string | null } | null): void {
  current = next;
}

/** /api/v2/ 요청(포털 제외)의 회사 헤더를 현재 회사 UUID 로 맞춘다. 서버가 소속을 다시 확인한다. */
const EXCLUDED = ['/api/v2/portal/', '/api/v2/onboarding/', '/api/v2/invites/', '/api/v2/files/upload/'];
/** 접두어 제외 아래에 있지만 defineRoute(회사 헤더 필수)·me/flags 라서 보정해야 하는 정확한 경로 */
const COMPANY_SCOPED = [
  /^\/api\/v2\/portal\/invites$/, /^\/api\/v2\/portal\/invites\/[^/]+\/revoke$/, /^\/api\/v2\/portal\/settings$/,
  /^\/api\/v2\/invites$/, /^\/api\/v2\/invites\/[^/]+\/revoke$/, /^\/api\/v2\/me\/flags$/, /^\/api\/v2\/me\/license$/,
];

function excluded(url: string): boolean {
  const path = url.split('?')[0];
  if (COMPANY_SCOPED.some((pattern) => pattern.test(path))) return false;
  return path === '/api/v2/me' || path.startsWith('/api/v2/me/') || EXCLUDED.some((prefix) => path.startsWith(prefix));
}

export function resolveCompanyHeader(url: string, value: string | null): string | null {
  if (!current || !url.startsWith('/api/v2/') || excluded(url)) return value;
  if (value === null || value === '' || value === current.code) return current.id;
  return value;
}
