import { isLocalInstallMode } from '@/lib/local/localMode';

export const reportError = (error: unknown, context?: { action?: string; severity?: 'WARN' | 'ERROR' }) => {
  // 1. 콘솔 출력
  console.error(`[Handled Error - ${context?.action || 'Unknown'}]:`, error);
  if (isLocalInstallMode()) return;

  // 2. 유저 정보 추출 (가능한 경우)
  let user_id = "anonymous";
  let company_code = "anonymous";
  
  if (typeof window !== "undefined") {
    try {
      const cached = localStorage.getItem("cachedAppUser");
      if (cached) {
        const appUser = JSON.parse(cached);
        user_id = appUser.uid || "anonymous";
        company_code = appUser.company_code || "anonymous";
      }
    } catch (e) {
      // ignore
    }
  }

  // 3. 어드민 시스템 로그 서버 전송
  fetch('/api/system/error-logs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: error instanceof Error ? (context?.action ? `[${context.action}] ${error.message}` : error.message) : String(error),
      stack: error instanceof Error ? error.stack : null,
      action: context?.action,
      severity: context?.severity || 'ERROR',
      url: typeof window !== 'undefined' ? window.location.href : '',
      userAgent: typeof window !== 'undefined' ? window.navigator.userAgent : '',
      user_id,
      company_code,
      timestamp: new Date().toISOString(),
    }),
  }).catch(() => {
    // 로깅 서버 자체가 죽었을 때의 2차 예외 방어
  });
};
