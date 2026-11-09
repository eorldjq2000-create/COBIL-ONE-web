'use client';
import { t } from './authHelpers';

export function AuthLoadingScreen() {
  return <main className="min-h-dvh grid place-items-center p-6 break-keep" role="status" aria-live="polite">{t('인증 상태를 확인 중입니다…')}</main>;
}
export function AuthBlockedScreen({ onRetry, onLogout }: { onRetry?: () => void; onLogout?: () => void } = {}) {
  return <main className="min-h-dvh grid content-center justify-items-center gap-4 p-6 break-keep">
    <h1 className="text-xl font-bold">{t('인증 상태 확인 실패')}</h1>
    <p role="alert">{t('접근할 수 없습니다. 다시 로그인하거나 담당자에게 문의해 주세요.')}</p>
    {onRetry && <button className="min-h-11 rounded border hover:bg-neutral-100 dark:hover:bg-neutral-800 px-4 focus-visible:ring-2" onClick={onRetry}>{t('다시 시도')}</button>}
    {onLogout && <button className="min-h-11 rounded border hover:bg-neutral-100 dark:hover:bg-neutral-800 px-4 focus-visible:ring-2" onClick={onLogout}>{t('로그아웃')}</button>}
  </main>;
}
export function AuthMaintenanceScreen({ message }: { message: string }) {
  return <main className="min-h-dvh grid place-items-center p-6 break-keep"><p role="status">{message}</p></main>;
}
