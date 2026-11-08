import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { signInWithPassword, signInWithKakao } from '@/lib/v2/auth';
import { getRouteLocale } from '@/utils/locale';
import { z } from 'zod';

const credentialsSchema = z.object({ email: z.email().max(254), password: z.string().min(1).max(4096) });

export function useLoginFlow() {
  const { lang, t } = useLanguage();
  const router = useRouter();
  const { me, currentUser, loading: authLoading } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  useEffect(() => {
    if (authLoading || !currentUser || !me) return;
    if (me.aal !== 'aal2' && (me.requiresMfa || currentUser.factors?.some(factor => factor.status === 'verified'))) return;
    const path = me.profile ? 'dashboard' : 'join-company';
    router.replace(`/${getRouteLocale(lang)}/${path}`);
  }, [authLoading, currentUser, me, router, lang]);

  async function handleLogin(event: React.FormEvent) {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true; setLoading(true); setError('');
    try {
      const credentials = credentialsSchema.parse({ email: email.trim(), password });
      await signInWithPassword(credentials.email, credentials.password);
      setPassword('');
    }
    catch { setError(t('auth.loginError')); document.getElementById('login-password')?.focus(); }
    finally { inFlight.current = false; setLoading(false); }
  }
  async function handleKakao() {
    if (inFlight.current) return;
    inFlight.current = true; setLoading(true); setError('');
    try {
      sessionStorage.setItem('authReturnLocale', getRouteLocale(lang));
      await signInWithKakao(`${window.location.origin}/auth/callback`);
    } catch { setError(t('auth.oauthError')); }
    finally { inFlight.current = false; setLoading(false); }
  }
  return { email, setEmail, password, setPassword, loading, handleLogin, handleKakao, error };
}
