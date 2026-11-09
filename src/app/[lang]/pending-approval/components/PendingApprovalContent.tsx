"use client";

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { signOut } from '@/lib/v2/auth';

export default function PendingApprovalContent() {
  const { t, lang } = useLanguage();
  const { me, reloadProfile } = useAuth();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (me?.profile?.member.status === 'ACTIVE' && me.profile.company.status === 'ACTIVE') {
      router.replace(`/${lang}/dashboard`);
    }
  }, [me, lang, router]);
  async function check() {
    if (busy) return;
    setBusy(true); setFailed(false);
    try { await reloadProfile(); } catch { setFailed(true); }
    finally { setBusy(false); }
  }
  return <main className="min-h-screen grid place-items-center p-4 break-keep bg-neutral-50 dark:bg-neutral-950">
    <section className="w-full max-w-md rounded-2xl border p-6 space-y-4 bg-white dark:bg-neutral-900">
      <h1 className="text-2xl font-bold text-balance">{t('가입 승인 대기 중')}</h1>
      <p>{t('auth.membershipPending')}</p>
      {failed && <p role="alert">{t('auth.profileError')}</p>}
      <button type="button" disabled={busy} onClick={() => { void check(); }}
        className="w-full rounded bg-blue-600 p-3 text-white hover:bg-blue-700 focus-visible:ring-2">
        {busy ? t('auth.loading') : t('auth.retry')}
      </button>
      <Link href={`/${lang}/join-company`} className="block p-3 text-blue-600 hover:underline focus-visible:ring-2">{t('auth.acceptInvite')}</Link>
      <button type="button" disabled={busy} onClick={() => {
        setBusy(true); void signOut().catch(() => setFailed(true)).finally(() => setBusy(false));
      }} className="w-full rounded border p-3 hover:bg-neutral-100 dark:hover:bg-neutral-800 focus-visible:ring-2">{t('auth.signOut')}</button>
    </section>
  </main>;
}
