/**
 * Outbound Host Allowlist Guard
 * 규격: AGENTS.md §0, .agents/rules/common-security.md §12
 */

// 코드 상수 허용 호스트
const STATIC_ALLOWED_HOSTS = new Set<string>([
  'www.koreaexim.go.kr',
  'koreaexim.go.kr',
  'api.portone.io',
  'generativelanguage.googleapis.com',
]);

// R2 서브도메인 검증 정규식: <accountId>.r2.cloudflarestorage.com
const R2_HOST_REGEX = /^[a-zA-Z0-9-]+\.r2\.cloudflarestorage\.com$/;

function extractHostname(urlOrHost: string | undefined): string | null {
  if (!urlOrHost) return null;
  const trimmed = urlOrHost.trim();
  if (!trimmed) return null;
  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      return new URL(trimmed).hostname.toLowerCase();
    }
    return new URL(`https://${trimmed}`).hostname.toLowerCase();
  } catch {
    return trimmed.toLowerCase();
  }
}

/**
 * 동적 환경변수 기반 허용 호스트 수집
 */
export function getDynamicAllowedHosts(): Set<string> {
  const hosts = new Set<string>();

  // Supabase
  const supabaseHost = extractHostname(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL);
  if (supabaseHost) hosts.add(supabaseHost);

  // 한국수출입은행 API Base (테스트 및 운영 환경)
  const eximHost = extractHostname(process.env.KOREAEXIM_API_BASE);
  if (eximHost) hosts.add(eximHost);

  // 추가 허용 호스트 env (쉼표 구분)
  if (process.env.ALLOWED_OUTBOUND_HOSTS) {
    process.env.ALLOWED_OUTBOUND_HOSTS.split(',').forEach((h) => {
      const parsed = extractHostname(h);
      if (parsed) hosts.add(parsed);
    });
  }

  // 테스트 및 개발 환경 루프백 허용
  const isTestOrDev =
    process.env.NODE_ENV === 'test' ||
    process.env.VITEST === 'true' ||
    process.env.NODE_ENV === 'development';

  if (isTestOrDev) {
    hosts.add('127.0.0.1');
    hosts.add('localhost');
  }

  return hosts;
}

/**
 * 주어진 호스트명이 송신 허용 목록에 있는지 검사합니다.
 */
export function isAllowedHost(host: string): boolean {
  const normalizedHost = host.toLowerCase().trim();
  if (!normalizedHost) return false;

  if (STATIC_ALLOWED_HOSTS.has(normalizedHost)) return true;
  if (R2_HOST_REGEX.test(normalizedHost)) return true;

  const dynamicHosts = getDynamicAllowedHosts();
  if (dynamicHosts.has(normalizedHost)) return true;

  return false;
}

/**
 * URL이 허용 목록에 속하는지 검증하고 URL 객체를 반환합니다.
 * 허용되지 않은 경우 즉시 OUTBOUND_BLOCKED_HOST 에러를 던집니다.
 */
export function assertAllowedUrl(input: string | URL): URL {
  const url = typeof input === 'string' ? new URL(input) : input;
  if (!isAllowedHost(url.hostname)) {
    throw new Error(`OUTBOUND_BLOCKED_HOST: Host '${url.hostname}' is not in outbound allowlist.`);
  }
  return url;
}
