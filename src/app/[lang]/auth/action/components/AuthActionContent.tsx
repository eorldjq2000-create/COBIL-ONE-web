"use client";

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLanguage } from '@/contexts/LanguageContext';
import { completeEmailAction, signOut } from '@/lib/v2/auth';
import { getSupabaseClient } from '@/lib/v2/supabase';
import { z } from 'zod';

export default function AuthActionContent() {
  const { t, lang } = useLanguage();
  const router = useRouter();
  const operation = useRef<ReturnType<typeof completeEmailAction> | null>(null);
  const busyRef = useRef(false);
  const [phase, setPhase] = useState<'checking' | 'recovery' | 'success' | 'error'>('checking');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let active = true;
    operation.current ??= completeEmailAction(window.location.href);
    void operation.current.then(action => {
      if (!active) return;
      if (action.type === 'recovery') setPhase('recovery');
      else { setPhase('success'); router.replace(action.redirectTo); }
    }).catch(() => { if (active) setPhase('error'); });
    return () => { active = false; };
  }, [router]);

  async function reset(event: React.FormEvent) {
    event.preventDefault();
    if (busyRef.current) return;
    if (!z.string().min(8).max(128).regex(/[^\p{L}\p{N}\s]/u).safeParse(password).success || password !== confirmation) {
      setError(true); input.current?.focus(); return;
    }
    busyRef.current = true; setBusy(true); setError(false);
    try {
      const { error } = await getSupabaseClient().auth.updateUser({ password });
      if (error) throw new Error('RESET_FAILED');
      setPassword(''); setConfirmation('');
      await signOut();
      setPhase('success');
    } catch { setError(true); }
    finally { busyRef.current = false; setBusy(false); }
  }
  return <main className="min-h-screen grid place-items-center p-4 break-keep bg-neutral-50 dark:bg-neutral-950">
    <section className="w-full max-w-md space-y-4 rounded-2xl border p-6 bg-white dark:bg-neutral-900">
      <h1 className="text-2xl font-bold text-balance">{t('auth.emailActionTitle')}</h1>
      {phase === 'checking' && <p role="status">{t('auth.loading')}</p>}
      {phase === 'error' && <p role="alert">{t('auth.emailActionError')}</p>}
      {phase === 'success' && <p role="status">{t('auth.emailActionSuccess')}</p>}
      {phase === 'recovery' && <form onSubmit={reset} className="space-y-4">
        <label htmlFor="new-password" className="block">{t('새 비밀번호')}</label>
        <input ref={input} id="new-password" name="new-password" type="password" autoComplete="new-password"
          required minLength={8} maxLength={128} value={password} onChange={event => setPassword(event.target.value)}
          aria-invalid={error} aria-describedby={error ? 'password-error' : 'password-help'}
          className="w-full rounded border p-3 text-base bg-transparent focus-visible:ring-2" />
        <p id="password-help">{t('auth.passwordHelp')}</p>
        <label htmlFor="confirm-password" className="block">{t('새 비밀번호 확인')}</label>
        <input id="confirm-password" name="confirm-password" type="password" autoComplete="new-password"
          required minLength={8} maxLength={128} value={confirmation} onChange={event => setConfirmation(event.target.value)}
          className="w-full rounded border p-3 text-base bg-transparent focus-visible:ring-2" />
        {error && <p id="password-error" role="alert">{t('auth.passwordResetError')}</p>}
        <button type="submit" disabled={busy} className="w-full rounded bg-blue-600 p-3 text-white hover:bg-blue-700 focus-visible:ring-2">
          {busy ? t('auth.loading') : t('비밀번호 변경하기')}
        </button>
      </form>}
      <Link href={`/${lang}/login`} className="block p-3 text-blue-600 hover:underline focus-visible:ring-2">{t('auth.returnToLogin')}</Link>
      {phase === 'error' && <Link href={`/${lang}/forgot-password`} className="block p-3 text-blue-600 hover:underline focus-visible:ring-2">{t('비밀번호 다시 찾기')}</Link>}
    </section>
  </main>;
}
