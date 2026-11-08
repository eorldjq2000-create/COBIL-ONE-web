'use client';

import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { logoutOperator, operatorRequest } from '../../lib/auth/operatorClient';
import { t } from '../../contexts/authHelpers';
import { MfaCodeForm } from './MfaCodeForm';

interface MfaEnrollPanelProps { onComplete: () => void; onCancel?: () => void; showLogout?: boolean }
export function MfaEnrollPanel({ onComplete, onCancel, showLogout }: MfaEnrollPanelProps) {
  const [setup, setSetup] = useState<{ factorId: string; otpauthUrl: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const pending = useRef<string | null>(null);
  const alive = useRef(true);
  const starting = useRef(false);
  const discard = async () => {
    const factorId = pending.current;
    pending.current = null;
    setSetup(null);
    if (factorId) await operatorRequest('/api/admin/mfa/setup', { method: 'DELETE', body: JSON.stringify({ factorId }) });
  };
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      const factorId = pending.current;
      pending.current = null;
      if (factorId) void operatorRequest('/api/admin/mfa/setup', { method: 'DELETE', body: JSON.stringify({ factorId }) }).catch(() => {});
    };
  }, []);
  return <section className="w-full max-w-md space-y-4 rounded-2xl border p-6 break-keep" aria-busy={busy}>
    <h1 className="text-xl font-bold">{t('인증기 등록')}</h1>
    {error && <p role="alert">{t('인증에 실패했습니다. 코드를 확인하고 다시 시도해 주세요.')}</p>}
    {setup ? <>
      <p>{t('인증기 앱으로 QR 코드를 스캔해 주세요.')}</p>
      <QRCodeSVG value={setup.otpauthUrl} size={200} role="img" aria-label={t('인증기 등록 QR 코드')} />
      <MfaCodeForm factorId={setup.factorId} enrollment onSuccess={() => { pending.current = null; setSetup(null); onComplete(); }}
        onLogout={() => { void discard().finally(() => logoutOperator()).catch(() => {}); }} />
    </> : <button disabled={busy} type="button" className="min-h-11 rounded border hover:bg-neutral-100 dark:hover:bg-neutral-800 px-4 focus-visible:ring-2" onClick={async () => {
      if (starting.current) return;
      starting.current = true;
      setBusy(true);
      setError(false);
      try {
        const result = await operatorRequest('/api/admin/mfa/setup', { method: 'POST', body: '{}' });
        pending.current = result.factorId;
        if (alive.current) setSetup({ factorId: result.factorId, otpauthUrl: result.otpauthUrl });
        else await discard();
      } catch { if (alive.current) setError(true); }
      finally { starting.current = false; if (alive.current) setBusy(false); }
    }}>{busy ? t('준비 중…') : t('인증기 등록')}</button>}
    {onCancel && <button type="button" className="min-h-11 rounded border hover:bg-neutral-100 dark:hover:bg-neutral-800 px-4 focus-visible:ring-2" onClick={() => { void discard().then(onCancel).catch(() => setError(true)); }}>{t('취소')}</button>}
    {showLogout && !setup && <button type="button" className="min-h-11 rounded border hover:bg-neutral-100 dark:hover:bg-neutral-800 px-4 focus-visible:ring-2" onClick={() => { void discard().finally(() => logoutOperator()).catch(() => {}); }}>{t('로그아웃')}</button>}
  </section>;
}
