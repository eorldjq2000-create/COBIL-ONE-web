'use client';

import React, { useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { signInWithCustomToken } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { useLanguage } from '@/contexts/LanguageContext';
import { portalLogin, PortalApiClientError } from '@/lib/portal/client/portalApi';
import { Building2, AlertCircle, Loader2 } from 'lucide-react';

export default function PortalLoginPage() {
  const { t } = useLanguage();
  const router = useRouter();
  const pathname = usePathname();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const langMatch = pathname?.match(/^\/([a-z]{2})(?:\/|$)/);
  const prefix = langMatch ? `/${langMatch[1]}` : '/ko';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setErrorMsg(t('이메일과 비밀번호를 모두 입력해 주세요.'));
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const res = await portalLogin({ email: email.trim(), password });

      if (res.status === 'PENDING_EMAIL') {
        setErrorMsg(t('이메일 인증이 완료되지 않았습니다. 이메일을 확인해 주세요.'));
        setIsSubmitting(false);
        return;
      }

      await signInWithCustomToken(auth, res.custom_token);
      router.replace(`${prefix}/portal`);
    } catch (err: unknown) {
      if (err instanceof PortalApiClientError) {
        setErrorMsg(err.userMessage);
      } else {
        setErrorMsg(t('로그인 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.'));
      }
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-md mx-auto px-4 py-8">
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-xl p-8 space-y-6">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-xl bg-blue-600 text-white flex items-center justify-center mx-auto shadow-md">
            <Building2 className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">
            {t('거래처 조회 포털')}
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            {t('초대받은 이메일 계정으로 로그인해 주세요')}
          </p>
        </div>

        {errorMsg && (
          <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 rounded-xl flex items-start gap-2.5 text-xs text-rose-700 dark:text-rose-300">
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span className="leading-relaxed">{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              {t('이메일')}
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t('이메일')}
              disabled={isSubmitting}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              {t('비밀번호')}
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t('비밀번호')}
              disabled={isSubmitting}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
            />
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-medium text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50 shadow-md shadow-blue-500/20"
          >
            {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{t('로그인')}</span>
          </button>
        </form>

        <div className="pt-2 text-center">
          <p className="text-[11px] text-neutral-400">
            {t('계정 문의는 거래처 담당자에게 연락 바랍니다')}
          </p>
        </div>
      </div>
    </div>
  );
}
