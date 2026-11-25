'use client';

import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { getSupabaseClient } from '@/lib/v2/supabase';
import { signOut } from '@/lib/v2/auth';
import { isLocalInstallMode } from '@/lib/local/localMode';
import { useLanguage } from '@/contexts/LanguageContext';

export function MfaVerification({ onVerified, onCancel }: { onVerified: () => Promise<void>; onCancel?: () => Promise<void> }) {
  const { t } = useLanguage();
  const [factor, setFactor] = useState('');
  const [uri, setUri] = useState('');
  const [code, setCode] = useState('');
  const [phase, setPhase] = useState<'loading' | 'setup' | 'verify' | 'error'>('loading');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const inFlight = useRef(false);
  const createdFactor = useRef<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (isLocalInstallMode()) {
      void onVerified().catch(() => { setPhase('error'); });
      return;
    }
    let active = true;
    void getSupabaseClient().auth.mfa.listFactors().then(({ data, error: failure }) => {
      if (!active) return;
      if (failure) { setPhase('error'); return; }
      const verified = data.totp.find(item => item.status === 'verified');
      setFactor(verified?.id ?? '');
      setPhase(verified ? 'verify' : 'setup');
    }).catch(() => { if (active) setPhase('error'); });
    return () => { active = false; };
  }, [retry]);

  async function enroll() {
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true); setError(false);
    try {
      const result = await getSupabaseClient().auth.mfa.enroll({
        factorType: 'totp', friendlyName: `COBIL-${crypto.randomUUID()}`, issuer: 'COBIL',
      });
      if (result.error) throw result.error;
      createdFactor.current = result.data.id;
      setFactor(result.data.id); setUri(result.data.totp.uri); setPhase('verify');
    } catch { setError(true); }
    finally { inFlight.current = false; setBusy(false); }
  }
  async function verify(event: React.FormEvent) {
    event.preventDefault();
    if (inFlight.current) return;
    if (!/^\d{6}$/.test(code)) { setError(true); input.current?.focus(); return; }
    inFlight.current = true; setBusy(true); setError(false);
    try {
      const mfa = getSupabaseClient().auth.mfa;
      const challenge = await mfa.challenge({ factorId: factor });
      if (challenge.error) throw challenge.error;
      const result = await mfa.verify({ factorId: factor, challengeId: challenge.data.id, code });
      if (result.error) throw result.error;
      const assurance = await mfa.getAuthenticatorAssuranceLevel();
      if (assurance.error || assurance.data.currentLevel !== 'aal2') throw new Error('MFA_REQUIRED');
      createdFactor.current = null; setUri(''); setCode('');
      await onVerified();
    } catch { setError(true); input.current?.focus(); }
    finally { inFlight.current = false; setBusy(false); }
  }
  async function cancel() {
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true);
    try {
      if (createdFactor.current) {
        const { error } = await getSupabaseClient().auth.mfa.unenroll({ factorId: createdFactor.current });
        if (error) throw new Error('MFA_CLEANUP_FAILED');
      }
      setUri(''); setCode('');
      if (onCancel) await onCancel();
      else await signOut();
    } catch { setError(true); }
    finally { inFlight.current = false; setBusy(false); }
  }
  return <section aria-labelledby="auth-mfa-title" className="w-full max-w-md space-y-4 rounded-2xl border p-6 bg-white dark:bg-neutral-900">
    <h1 id="auth-mfa-title" className="text-xl font-bold text-balance">{t('auth.mfa.title')}</h1>
    <p>{t('auth.mfa.description')}</p>
    {phase === 'loading' && <p role="status">{t('auth.loading')}</p>}
    {phase === 'error' && <><p role="alert">{t('auth.mfa.error')}</p>
      <button type="button" onClick={() => { setPhase('loading'); setRetry(value => value + 1); }}
        className="p-3 border rounded hover:bg-neutral-100 focus-visible:ring-2">{t('auth.retry')}</button></>}
    {phase === 'setup' && <button type="button" disabled={busy} onClick={() => { void enroll(); }}
      className="w-full rounded bg-blue-600 p-3 text-white hover:bg-blue-700 focus-visible:ring-2 disabled:opacity-50">{t('auth.mfa.setup')}</button>}
    {uri && <div role="img" aria-label={t('auth.mfa.qrLabel')} className="flex justify-center p-4 bg-white">
      <QRCodeSVG value={uri} size={192} aria-hidden="true" />
    </div>}
    {phase === 'verify' && <form onSubmit={verify} className="space-y-3">
      <label htmlFor="auth-mfa-code" className="block">{t('auth.mfa.code')}</label>
      <input ref={input} id="auth-mfa-code" name="totp" type="text" inputMode="numeric" autoComplete="one-time-code"
        spellCheck={false} value={code} onChange={event => setCode(event.target.value.replace(/\s/g, ''))}
        maxLength={6} aria-invalid={error} aria-describedby={error ? 'auth-mfa-error' : undefined}
        className="w-full border rounded p-3 text-neutral-900 bg-white dark:text-white dark:bg-neutral-950 focus-visible:ring-2" />
      <button type="submit" disabled={busy} className="w-full rounded bg-blue-600 p-3 text-white hover:bg-blue-700 focus-visible:ring-2 disabled:opacity-50">
        {busy ? t('auth.loading') : t('auth.mfa.verify')}
      </button>
    </form>}
    {error && <p id="auth-mfa-error" role="alert">{t('auth.mfa.error')}</p>}
    <button type="button" disabled={busy} onClick={() => { void cancel(); }}
      className="w-full border rounded p-3 hover:bg-neutral-100 dark:hover:bg-neutral-800 focus-visible:ring-2">{onCancel ? t('auth.cancelMfa') : t('auth.signOut')}</button>
  </section>;
}
