'use client';

import { useId, useRef, useState } from 'react';
import { getOperatorProfile, logoutOperator, operatorRequest } from '../../lib/auth/operatorClient';
import { t } from '../../contexts/authHelpers';

interface MfaCodeFormProps {
  onSuccess?: () => void;
  onLogout?: () => void;
  factorId?: string;
  enrollment?: boolean;
}
export function MfaCodeForm({ onSuccess, onLogout, factorId, enrollment }: MfaCodeFormProps) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<'format' | 'verify' | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);
  const id = useId();
  return <section className="w-full max-w-md space-y-4 rounded-2xl border bg-white p-6 dark:bg-neutral-900 break-keep">
    <form className="space-y-4" aria-busy={busy}
      onKeyDown={(event) => { if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault(); }}
      onSubmit={async (event) => {
        event.preventDefault();
        if (submitting.current) return;
        if (!/^\d{6}$/.test(code.trim())) { setError('format'); input.current?.focus(); return; }
        submitting.current = true;
        setBusy(true);
        setError(null);
        try {
          const status = factorId ? null : await operatorRequest('/api/admin/mfa/status');
          const selected = factorId || status?.factors?.[0]?.id;
          if (!selected) throw new Error('MFA_FACTOR_REQUIRED');
          await operatorRequest(`/api/admin/mfa/${enrollment ? 'enroll' : 'verify'}`, {
            method: 'POST', body: JSON.stringify({ factorId: selected, code: code.trim() }),
          });
          const profile = await getOperatorProfile();
          if (!profile.operatorMfaOk || profile.aal !== 'aal2') throw new Error('MFA_REQUIRED');
          setCode('');
          await onSuccess?.();
        } catch { setError('verify'); input.current?.focus(); }
        finally { submitting.current = false; setBusy(false); }
      }}>
      <label htmlFor={id} className="block">{t('2차 인증 코드')}</label>
      <input ref={input} id={id} name="totp" inputMode="numeric" autoComplete="one-time-code" spellCheck={false} maxLength={6} value={code}
        onChange={(event) => setCode(event.target.value)} aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined}
        className="min-h-11 w-full rounded border hover:bg-neutral-100 dark:hover:bg-neutral-800 px-3 text-base focus-visible:ring-2" />
      {error && <p id={`${id}-error`} role="alert">{error === 'format' ? t('6자리 숫자를 입력해 주세요.') : t('인증에 실패했습니다. 코드를 확인하고 다시 시도해 주세요.')}</p>}
      <button disabled={busy} className="min-h-11 rounded bg-blue-700 hover:bg-blue-800 px-4 text-white focus-visible:ring-2 disabled:opacity-50">{busy ? t('인증 중…') : t('인증하기')}</button>
    </form>
    <p className="text-sm leading-relaxed">{t('기기 분실 복구는 준비 중입니다. 담당자에게 문의해 주세요.')}</p>
    <button type="button" className="min-h-11 rounded border hover:bg-neutral-100 dark:hover:bg-neutral-800 px-4 focus-visible:ring-2" onClick={() => { if (onLogout) onLogout(); else void logoutOperator().catch(() => {}); }}>{t('로그아웃')}</button>
  </section>;
}
