'use client';

import React, { useState, useRef } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { portalChangePassword, PortalApiClientError } from '@/lib/portal/client/portalApi';
import { KeyRound, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';

export function PasswordChangeCard() {
  const { t } = useLanguage();

  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwSuccess, setPwSuccess] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const savingRef = useRef(false);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current) return;
    setPwError(null);
    setPwSuccess(false);

    if (!currentPw || !newPw) {
      setPwError(t('현재 비밀번호와 새 비밀번호를 모두 입력해 주세요.'));
      return;
    }
    if (newPw !== confirmPw) {
      setPwError(t('새 비밀번호가 일치하지 않습니다.'));
      return;
    }

    savingRef.current = true;
    setPwSaving(true);
    try {
      await portalChangePassword({ current_password: currentPw, new_password: newPw });
      setPwSuccess(true);
      setCurrentPw('');
      setNewPw('');
      setConfirmPw('');
    } catch (err: unknown) {
      const error = err as { code?: string; message?: string };
      const code = error?.code;
      const msg = String(error?.message ?? '').toLowerCase();
      if (code === 'reauthentication_needed') {
        setPwError(t('보안을 위해 다시 로그인한 뒤 비밀번호를 바꿔 주세요.'));
      } else if (code === 'weak_password') {
        setPwError(t('새 비밀번호가 보안 기준(12자 이상, 대·소문자·숫자·기호)에 맞지 않습니다.'));
      } else if (code === 'same_password') {
        setPwError(t('지금 비밀번호와 다른 비밀번호를 입력해 주세요.'));
      } else if (code === 'invalid_credentials' || msg.includes('current password')) {
        setPwError(t('현재 비밀번호가 올바르지 않습니다.'));
      } else if (err instanceof PortalApiClientError) {
        setPwError(err.userMessage);
      } else {
        setPwError(t('비밀번호 변경 중 오류가 발생했습니다.'));
      }
    } finally {
      savingRef.current = false;
      setPwSaving(false);
    }
  };

  return (
    <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm p-6 space-y-4">
      <div className="flex items-center gap-2 border-b border-neutral-100 dark:border-neutral-800 pb-3">
        <KeyRound className="w-4 h-4 text-blue-600" />
        <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">{t('비밀번호 변경')}</h2>
      </div>

      {pwSuccess && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 rounded-xl text-xs text-emerald-700 dark:text-emerald-300 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-semibold">{t('비밀번호가 안전하게 변경되었습니다.')}</p>
            <p className="text-[11px] text-emerald-600 dark:text-emerald-400">
              {t('보안을 위해 다른 기기에서는 자동으로 로그아웃됩니다.')}
            </p>
          </div>
        </div>
      )}

      {pwError && (
        <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 rounded-xl text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{pwError}</span>
        </div>
      )}

      <form onSubmit={handleChangePassword} className="space-y-3 text-xs">
        <div>
          <label className="text-neutral-700 dark:text-neutral-300 font-semibold block mb-1">{t('현재 비밀번호')}</label>
          <input
            type="password"
            value={currentPw}
            onChange={(e) => setCurrentPw(e.target.value)}
            placeholder={t('현재 비밀번호')}
            required
            className="w-full px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100"
          />
        </div>
        <div>
          <label className="text-neutral-700 dark:text-neutral-300 font-semibold block mb-1">{t('새 비밀번호')}</label>
          <input
            type="password"
            value={newPw}
            onChange={(e) => setNewPw(e.target.value)}
            placeholder={t('새 비밀번호')}
            required
            className="w-full px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100"
          />
        </div>
        <div>
          <label className="text-neutral-700 dark:text-neutral-300 font-semibold block mb-1">{t('새 비밀번호 확인')}</label>
          <input
            type="password"
            value={confirmPw}
            onChange={(e) => setConfirmPw(e.target.value)}
            placeholder={t('새 비밀번호 확인')}
            required
            className="w-full px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100"
          />
        </div>

        <button
          type="submit"
          disabled={pwSaving}
          className="w-full py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium flex items-center justify-center gap-2 disabled:opacity-50 transition-colors"
        >
          {pwSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          <span>{t('비밀번호 변경')}</span>
        </button>
      </form>
    </div>
  );
}
