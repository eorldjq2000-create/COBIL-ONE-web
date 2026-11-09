"use client";

import { useRef, useState } from 'react';
import Link from 'next/link';
import { z } from 'zod';
import { getSupabaseClient } from '@/lib/v2/supabase';
import { useLanguage } from '@/contexts/LanguageContext';

export default function ForgotPasswordContent() {
  const { t, lang } = useLanguage();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState(false);
  const inFlight = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const nextSendAt = useRef(0);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (inFlight.current || Date.now() < nextSendAt.current) return;
    const parsed = z.email().max(254).safeParse(email.trim());
    if (!parsed.success) { setError(true); input.current?.focus(); return; }
    inFlight.current = true; setBusy(true); setError(false); setSent(false);
    try {
      const { error } = await getSupabaseClient().auth.resetPasswordForEmail(parsed.data, {
        redirectTo: `${window.location.origin}/${lang}/auth/action?type=recovery`,
      });
      if (error && !['user_not_found', 'email_not_found'].includes(error.code ?? '')) throw new Error('RESET_FAILED');
      nextSendAt.current = Date.now() + 60000;
      setSent(true);
    } catch { setError(true); }
    finally { inFlight.current = false; setBusy(false); }
  }
  return <main className="min-h-screen grid place-items-center p-4 break-keep bg-neutral-50 dark:bg-neutral-950">
    <section className="w-full max-w-md space-y-4 rounded-2xl border p-6 bg-white dark:bg-neutral-900">
      <h1 className="text-2xl font-bold text-balance">{t('비밀번호 찾기')}</h1>
      <form onSubmit={submit} className="space-y-4">
        <label htmlFor="forgot-email" className="block">{t('이메일 주소')}</label>
        <input ref={input} id="forgot-email" name="email" type="email" autoComplete="email" spellCheck={false}
          required maxLength={254} value={email} onChange={event => setEmail(event.target.value)}
          aria-invalid={error} aria-describedby={error ? 'forgot-error' : undefined}
          className="w-full rounded border p-3 text-base bg-transparent focus-visible:ring-2" />
        {error && <p id="forgot-error" role="alert">{t('auth.resetEmailError')}</p>}
        {sent && <p role="status">{t('auth.resetEmailSent')}</p>}
        <button type="submit" disabled={busy} className="w-full rounded bg-blue-600 p-3 text-white hover:bg-blue-700 focus-visible:ring-2">
          {busy ? t('auth.loading') : t('auth.sendResetEmail')}
        </button>
      </form>
      <Link href={`/${lang}/login`} className="block p-3 text-blue-600 hover:underline focus-visible:ring-2">{t('auth.returnToLogin')}</Link>
    </section>
  </main>;
}
