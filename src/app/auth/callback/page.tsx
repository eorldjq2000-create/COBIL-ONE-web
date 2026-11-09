'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useLanguage } from '@/contexts/LanguageContext';
import { completeEmailAction } from '@/lib/v2/auth';
import { v2Fetch } from '@/lib/v2/client';
import { meSchema } from '@/lib/v2/profile';

export default function AuthCallback() {
  const { t } = useLanguage();
  const [failed, setFailed] = useState(false);
  const operation = useRef<Promise<void> | null>(null);
  useEffect(() => {
    let active = true;
    operation.current ??= (async () => {
      await completeEmailAction(window.location.href);
      const me = meSchema.parse(await v2Fetch('/api/v2/me', { cache: 'no-store' }));
      const saved = sessionStorage.getItem('authReturnLocale');
      const lang = saved && ['ko', 'en', 'ja', 'zh'].includes(saved) ? saved : 'ko';
      sessionStorage.removeItem('authReturnLocale');
      window.location.replace(`/${lang}/${me.profile ? 'dashboard' : 'join-company'}`);
    })();
    void operation.current.catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);
  return <main className="p-8 text-center space-y-4">
    <p role={failed ? 'alert' : 'status'}>{failed ? t('auth.oauthError') : t('auth.loading')}</p>
    {failed && <Link href="/ko/login">{t('auth.returnToLogin')}</Link>}
  </main>;
}
