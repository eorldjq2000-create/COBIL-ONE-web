/**
 * 정밀 도메인(Hostname) 기반 CSRF 및 Origin 검증 헬퍼
 * 부분문자열(includes) 매칭으로 인한 우회(evilcobil.kr.attacker.com 등)를 원천 차단합니다.
 */
export function isAllowedOrigin(originHeader: string | null | undefined, siteUrl?: string): boolean {
  if (!originHeader) return true; // Server-to-server or non-browser direct request

  try {
    const originUrl = new URL(originHeader);
    const hostname = originUrl.hostname.toLowerCase();

    // 1. Localhost 및 개발 환경
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return true;
    }

    // 2. 정식 도메인 (cobil.kr 및 서브도메인 *.cobil.kr)
    if (hostname === 'cobil.kr' || hostname.endsWith('.cobil.kr')) {
      return true;
    }

    // 3. Vercel 배포 도메인 (*.vercel.app)
    if (hostname.endsWith('.vercel.app')) {
      return true;
    }

    // 4. 지정된 siteUrl 도메인과 일치하는 경우
    if (siteUrl) {
      try {
        const siteOriginUrl = new URL(siteUrl);
        if (hostname === siteOriginUrl.hostname.toLowerCase()) {
          return true;
        }
      } catch {
        // invalid siteUrl format
      }
    }

    return false;
  } catch {
    return false;
  }
}
