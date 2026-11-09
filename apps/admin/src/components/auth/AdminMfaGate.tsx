'use client';

import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { t } from '../../contexts/authHelpers';
import { logoutOperator, operatorRequest } from '../../lib/auth/operatorClient';
import { MfaCodeForm } from './MfaCodeForm';
import { MfaEnrollPanel } from './MfaEnrollPanel';
import { AuthLoadingScreen, AuthBlockedScreen } from '../../contexts/AuthStatusScreens';

export function AdminMfaGate({ children }: { children: React.ReactNode }) {
  const { operator, company, refreshOperator, selectCompany, clearCompany } = useAuth();
  const [status, setStatus] = useState<any>(null);
  const [failed, setFailed] = useState(false);
  const [companyId, setCompanyId] = useState('');
  const [companyError, setCompanyError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);
  const logout = () => { void logoutOperator().catch(() => {}); };
  useEffect(() => {
    const controller = new AbortController();
    setStatus(null);
    setFailed(false);
    void operatorRequest('/api/admin/mfa/status', { signal: controller.signal }).then((result) => {
      if (!controller.signal.aborted) setStatus(result);
    }).catch((error) => { if (error.name !== 'AbortError') setFailed(true); });
    return () => controller.abort();
  }, [operator?.authUserId, operator?.aal, retry]);

  if (!operator || failed) return <AuthBlockedScreen onRetry={() => setRetry((value) => value + 1)} onLogout={logout} />;
  if (!status) return <AuthLoadingScreen />;
  if (!operator.operatorMfaOk) {
    return <main className="min-h-dvh grid place-items-center p-4 break-keep">
      {status.outcome === 'enroll' ? <MfaEnrollPanel onComplete={refreshOperator} showLogout /> :
        status.outcome === 'challenge' && status.factors?.[0]?.id ?
          <MfaCodeForm factorId={status.factors[0].id} onSuccess={refreshOperator} onLogout={logout} /> :
          <AuthBlockedScreen onRetry={() => setRetry((value) => value + 1)} onLogout={logout} />}
    </main>;
  }
  if (status.outcome !== 'ok' || status.aal !== 'aal2') return <AuthBlockedScreen onRetry={refreshOperator} onLogout={logout} />;
  return <>
    <nav aria-label={t('회사 선택')} className="flex flex-wrap items-center gap-3 border-b p-3 break-keep">
      {company && <><span>{company.name}</span><button type="button" className="min-h-11 rounded border hover:bg-neutral-100 dark:hover:bg-neutral-800 px-3 focus-visible:ring-2" onClick={() => { clearCompany?.(); setCompanyId(''); }}>{t('회사 다시 선택')}</button></>}
      <button type="button" className="min-h-11 rounded border hover:bg-neutral-100 dark:hover:bg-neutral-800 px-3 focus-visible:ring-2" onClick={logout}>{t('로그아웃')}</button>
    </nav>
    {company ? <div key={company.id}>{children}</div> :
      <main className="mx-auto max-w-md p-6 break-keep">
        <form className="space-y-4" aria-busy={busy}
          onKeyDown={(event) => { if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault(); }}
          onSubmit={async (event) => {
            event.preventDefault();
            if (submitting.current) return;
            if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(companyId)) { setCompanyError(true); inputRef.current?.focus(); return; }
            submitting.current = true;
            setBusy(true);
            setCompanyError(false);
            try { await selectCompany?.(companyId); }
            catch { setCompanyError(true); inputRef.current?.focus(); }
            finally { submitting.current = false; setBusy(false); }
          }}>
          <label htmlFor="operator-company" className="block">{t('회사 UUID')}</label>
          <input ref={inputRef} id="operator-company" name="companyId" autoComplete="off" spellCheck={false} required value={companyId}
            onChange={(event) => setCompanyId(event.target.value)} aria-invalid={companyError} aria-describedby={companyError ? 'company-error' : undefined}
            className="min-h-11 w-full rounded border hover:bg-neutral-100 dark:hover:bg-neutral-800 px-3 text-base focus-visible:ring-2" />
          {companyError && <p id="company-error" role="alert">{t('회사를 확인할 수 없습니다. UUID와 연결 상태를 확인해 주세요.')}</p>}
          <button disabled={busy} className="min-h-11 rounded bg-blue-700 hover:bg-blue-800 px-4 text-white focus-visible:ring-2 disabled:opacity-50">{t('회사 선택')}</button>
        </form>
      </main>}
  </>;
}
