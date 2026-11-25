"use client";

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { z } from 'zod';
import { getSupabaseClient } from '@/lib/v2/supabase';
import { getAccessSession, refreshAccessSession, signOut } from '@/lib/v2/auth';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { isLocalInstallMode } from '@/lib/local/localMode';
import { getRouteLocale } from '@/utils/locale';

export default function VerifyEmailContent() {
  const { t, lang } = useLanguage();
  const routeLang = getRouteLocale(lang);
  const localMode = isLocalInstallMode();
  const { currentUser, reloadProfile } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<'sent' | 'error' | 'unverified' | null>(null);
  const inFlight = useRef(false);
  const nextSendAt = useRef(0);

  useEffect(() => {
    if (localMode) {
      router.replace(`/${routeLang}/${currentUser ? 'join-company' : 'login'}`);
      return;
    }
    try {
      const draft = JSON.parse(sessionStorage.getItem('w4:onboarding') ?? 'null');
      if (z.email().safeParse(draft?.email).success) setEmail(draft.email);
    } catch { /* 입력해서 재개할 수 있다. */ }
  }, [localMode, currentUser, routeLang, router]);

  if (localMode) {
    return (
      <main className="min-h-screen grid place-items-center p-4 break-keep bg-neutral-50 dark:bg-neutral-950">
        <section className="w-full max-w-md space-y-4 rounded-2xl border p-6 bg-white dark:bg-neutral-900 text-center">
          <h1 className="text-xl font-bold">{t('로컬 설치형은 이메일 인증이 필요하지 않습니다')}</h1>
          <Link
            href={`/${routeLang}/${currentUser ? 'join-company' : 'login'}`}
            className="block w-full p-3 rounded bg-blue-600 text-white hover:bg-blue-700"
          >
            {currentUser ? t('회사 연결로 이동') : t('auth.returnToLogin')}
          </Link>
        </section>
      </main>
    );
  }

  async function run(check: boolean) {
    if (inFlight.current || (!check && Date.now() < nextSendAt.current)) return;
    inFlight.current = true; setBusy(true); setMessage(null);
    try {
      const auth = getSupabaseClient().auth;
      if (check) {
        const { data, error } = await auth.getUser();
        if (error || !data.user) { router.replace(`/${routeLang}/login`); return; }
        if (!data.user.email_confirmed_at) { setMessage('unverified'); return; }
        const session = await getAccessSession();
        if (!session) throw new Error('SESSION_UNAVAILABLE');
        await refreshAccessSession(session);
        await reloadProfile();
        router.replace(`/${routeLang}/join-company`);
      } else {
        const address = z.email().max(254).parse(email.trim());
        const { error } = await auth.resend({ type: 'signup', email: address,
          options: { emailRedirectTo: `${window.location.origin}/${routeLang}/auth/action?type=signup` } });
        if (error && !['user_not_found', 'email_not_found'].includes(error.code ?? '')) throw new Error('RESEND_FAILED');
        nextSendAt.current = Date.now() + 60000;
        setMessage('sent');
      }
    } catch { setMessage('error'); }
    finally { inFlight.current = false; setBusy(false); }
  }
  return <main className="min-h-screen grid place-items-center p-4 break-keep bg-neutral-50 dark:bg-neutral-950">
    <section className="w-full max-w-md space-y-4 rounded-2xl border p-6 bg-white dark:bg-neutral-900">
      <h1 className="text-2xl font-bold text-balance">{t('이메일 인증이 필요합니다')}</h1>
      <p>{t('auth.checkEmail')}</p>
      <label htmlFor="verification-email" className="block">{t('이메일 주소')}</label>
      <input id="verification-email" name="email" type="email" autoComplete="email" spellCheck={false}
        value={email} onChange={event => setEmail(event.target.value)}
        className="w-full rounded border p-3 text-base bg-transparent focus-visible:ring-2" />
      {message === 'sent' && <p role="status">{t('auth.checkEmail')}</p>}
      {message === 'error' && <p role="alert">{t('auth.resetEmailError')}</p>}
      {message === 'unverified' && <p role="alert">{t('auth.emailUnverified')}</p>}
      <button type="button" disabled={busy} onClick={() => { void run(true); }} className="w-full p-3 rounded bg-blue-600 text-white hover:bg-blue-700 focus-visible:ring-2">
        {busy ? t('auth.loading') : t('인증 완료 확인 (새로고침)')}
      </button>
      <button type="button" disabled={busy} onClick={() => { void run(false); }} className="w-full p-3 border rounded hover:bg-neutral-100 dark:hover:bg-neutral-800 focus-visible:ring-2">
        {t('인증 메일 다시 보내기')}
      </button>
      <button type="button" onClick={() => { void signOut().then(() => router.replace(`/${routeLang}/login`)).catch(() => setMessage('error')); }}
        className="w-full p-3 border rounded hover:bg-neutral-100 dark:hover:bg-neutral-800 focus-visible:ring-2">{t('auth.signOut')}</button>
    </section>
  </main>;
}
