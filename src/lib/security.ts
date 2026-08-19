/**
 * Allowed origin checker helper to prevent CSRF bypass vulnerability.
 * Performs exact hostname check or exact subdomain check for allowed domains.
 */
export function isAllowedOrigin(origin: string | null | undefined): boolean {
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    const hostname = parsed.hostname.toLowerCase();
    
    // 허용 도메인: cobil.kr 및 subdomains (*.cobil.kr), vercel.app 및 subdomains (*.vercel.app), localhost 개발 환경
    if (hostname === 'cobil.kr' || hostname.endsWith('.cobil.kr')) {
      return true;
    }
    if (hostname === 'vercel.app' || hostname.endsWith('.vercel.app')) {
      return true;
    }
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return true;
    }
    return false;
  } catch (err) {
    return false;
  }
}
