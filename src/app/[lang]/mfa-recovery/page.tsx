"use client";

import Link from 'next/link';
import { useLanguage } from '@/contexts/LanguageContext';
import { useMfaRecovery } from './useMfaRecovery';
import { MfaRecoveryReadyStep } from './MfaRecoveryReadyStep';

export default function MfaRecoveryPage() {
  const { t, lang } = useLanguage();
  const flow = useMfaRecovery();
  return <main className="min-h-screen grid place-items-center p-4 break-keep bg-neutral-50 dark:bg-neutral-950">
    <section className="w-full max-w-md rounded-2xl border p-6 space-y-4 bg-white dark:bg-neutral-900">
      <h1 className="text-2xl font-bold text-balance">{t('auth.mfa.title')}</h1>
      {flow.status === 'verifying' && <p role="status">{t('auth.loading')}</p>}
      {flow.status === 'unavailable' && <p role="status">{t('auth.mfa.recoveryPending')}</p>}
      {flow.status === 'error' && <p role="alert">{t('auth.mfa.error')}</p>}
      {flow.status === 'ready' && <>
        <p>{t('auth.mfa.useExistingFactor')}</p>
        <MfaRecoveryReadyStep otpauthUrl="" secretKey="" copied={false} onCopySecret={() => {}}
          code={flow.code} setCode={flow.setCode} loading={flow.loading} onVerify={flow.handleVerify} />
      </>}
      {flow.failed && <p id="recovery-error" role="alert">{t('auth.mfa.error')}</p>}
      {flow.status === 'success' && <>
        <p role="status">{t('auth.mfa.verified')}</p>
        <Link href={`/${lang}/dashboard`} className="block p-3 text-blue-600 hover:underline focus-visible:ring-2">{t('auth.continueWork')}</Link>
      </>}
      <Link href={`/${lang}/login`} className="block p-3 text-blue-600 hover:underline focus-visible:ring-2">{t('auth.returnToLogin')}</Link>
    </section>
  </main>;
}
