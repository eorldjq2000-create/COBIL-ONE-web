'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useLanguage } from '@/contexts/LanguageContext';
import { getSupabaseClient } from '@/lib/v2/supabase';
import { v2Fetch } from '@/lib/v2/client';
import { meSchema } from '@/lib/v2/profile';

export default function AuthCallback() {
  const { t } = useLanguage();
  const [failed, setFailed] = useState(false);
  const operation = useRef<Promise<void> | null>(null);
  useEffect(() => {
    let active = true;
    operation.current ??= (async () => {
      const params = new URLSearchParams(window.location.search);
      const code = params.get('code');
      // OAuth 오류 원문과 인증 코드는 화면·로그에 복사하지 않는다.
      window.history.replaceState(null, '', '/auth/callback');
      if (!code || params.has('error')) throw new Error('OAUTH_CALLBACK_FAILED');
      const { error } = await getSupabaseClient().auth.exchangeCodeForSession(code);
      if (error) throw error;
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
