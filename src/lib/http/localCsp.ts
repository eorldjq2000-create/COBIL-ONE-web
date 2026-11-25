import { isLocalInstallMode } from '@/lib/local/localMode';

/**
 * 로컬 설치판 CSP — 브라우저가 같은 PC·LAN 의 앱 서버 밖으로 요청하지 못하게 한다.
 * frame/worker/media 의 blob: 은 도면·세금계산서 미리보기(blob URL iframe) 때문.
 * ponytail: script-src 'unsafe-inline' 은 Next 인라인 부트스트랩 때문에 남긴 부채 — 전 화면 nonce 적용 때 뺀다.
 */
export function buildLocalCsp(isDev: boolean): string {
  const script = isDev ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'" : "script-src 'self' 'unsafe-inline'";
  return [
    "default-src 'self'",
    script,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "worker-src 'self' blob:",
    "media-src 'self' blob: data:",
    "frame-src 'self' blob: data:",
    "frame-ancestors 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

/** 로컬 모드이고 CSP 가 아직 없을 때만 붙인다(기사 화면 nonce CSP 는 그대로 둔다). */
export function withLocalCsp<T extends Response>(res: T): T {
  if (!isLocalInstallMode() || res.headers.has('Content-Security-Policy')) return res;
  res.headers.set('Content-Security-Policy', buildLocalCsp(process.env.NODE_ENV === 'development'));
  return res;
}
