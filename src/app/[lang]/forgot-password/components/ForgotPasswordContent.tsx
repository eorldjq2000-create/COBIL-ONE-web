"use client";

import { useRef, useState } from 'react';
import Link from 'next/link';
import { z } from 'zod';
import { getSupabaseClient } from '@/lib/v2/supabase';
import { useLanguage } from '@/contexts/LanguageContext';
import { isLocalInstallMode } from '@/lib/local/localMode';
import { getRouteLocale } from '@/utils/locale';

export default function ForgotPasswordContent() {
  const { t, lang } = useLanguage();
  const routeLang = getRouteLocale(lang);
  const localMode = isLocalInstallMode();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState(false);
  const inFlight = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const nextSendAt = useRef(0);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (localMode || inFlight.current || Date.now() < nextSendAt.current) return;
    const parsed = z.email().max(254).safeParse(email.trim());
    if (!parsed.success) { setError(true); input.current?.focus(); return; }
    inFlight.current = true; setBusy(true); setError(false); setSent(false);
    try {
      const { error } = await getSupabaseClient().auth.resetPasswordForEmail(parsed.data, {
        redirectTo: `${window.location.origin}/${routeLang}/auth/action?type=recovery`,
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
      {localMode ? (
        <div role="status" className="space-y-3 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 text-sm text-amber-950 dark:text-amber-100">
          <p className="font-semibold">{t('로컬 설치형(사내 서버)에서는 외부 비밀번호 재설정 메일이 발송되지 않습니다.')}</p>
          <p>{t('직원은 회사 대표자/관리자에게 비밀번호 초기화를 요청해 주세요. 로그인 상태라면 [설정 → 보안] 메뉴에서 직접 변경할 수 있습니다.')}</p>
        </div>
      ) : (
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
      )}
      <Link href={`/${routeLang}/login`} className="block text-center rounded-xl bg-neutral-100 dark:bg-neutral-800 p-3 text-blue-600 dark:text-blue-400 font-medium hover:underline focus-visible:ring-2">{t('auth.returnToLogin')}</Link>
    </section>
  </main>;
}
