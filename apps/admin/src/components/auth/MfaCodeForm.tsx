"use client";

import React, { useState } from 'react';
import { auth } from '@/lib/firebase';
import { signOut } from 'firebase/auth';
import { Shield, KeyRound, LogOut, Loader2, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';

interface MfaCodeFormProps {
  onSuccess?: () => void;
  onLogout?: () => void;
}

export function MfaCodeForm({ onSuccess, onLogout }: MfaCodeFormProps) {
  const [isBackupMode, setIsBackupMode] = useState(false);
  const [code, setCode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleLogout = async () => {
    try {
      if (onLogout) {
        onLogout();
      } else {
        await signOut(auth);
      }
    } catch {
      toast.error('로그아웃 중 오류가 발생했습니다.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = code.trim();
    if (!cleanCode) {
      setErrorMessage(isBackupMode ? '백업 코드를 입력해주세요.' : '6자리 OTP 코드를 입력해주세요.');
      return;
    }

    if (!isBackupMode && !/^\d{6}$/.test(cleanCode)) {
      setErrorMessage('6자리 숫자를 정확히 입력해주세요.');
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);

    try {
      const user = auth.currentUser;
      if (!user) throw new Error('인증 세션이 유효하지 않습니다. 다시 로그인해주세요.');
      const token = await user.getIdToken();

      const res = await fetch('/api/admin/mfa/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ code: cleanCode }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        if (res.status === 429) {
          throw new Error('10회 실패로 계정이 15분간 잠겼습니다. 15분 후 다시 시도해주세요.');
        }
        throw new Error(data.error || '인증에 실패했습니다. 코드를 다시 확인해주세요.');
      }

      if (data.refreshToken && auth.currentUser) {
        await auth.currentUser.getIdToken(true);
      }

      toast.success(isBackupMode ? '백업 코드로 인증되었습니다.' : '2차 인증이 완료되었습니다.');
      if (onSuccess) {
        onSuccess();
      }
    } catch (err: any) {
      setErrorMessage(err.message || '인증 처리 중 오류가 발생했습니다.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full max-w-md bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-xl p-8 transition-all">
      <div className="flex flex-col items-center text-center mb-6">
        <div className="w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-4 border border-blue-100 dark:border-blue-800">
          {isBackupMode ? <KeyRound className="w-7 h-7" /> : <Shield className="w-7 h-7" />}
        </div>
        <h2 className="text-xl font-bold text-neutral-900 dark:text-white">
          {isBackupMode ? '백업 코드 인증' : '2차 인증 (OTP)'}
        </h2>
        <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1.5 leading-relaxed">
          {isBackupMode
            ? '보관 중인 10자리 1회용 백업 코드를 입력해주세요.'
            : '인증기 앱(Google OTP 등)에 표시된 6자리 코드를 입력해주세요.'}
        </p>
      </div>

      {errorMessage && (
        <div className="mb-5 p-3.5 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 rounded-xl flex items-start gap-2.5 text-xs text-red-600 dark:text-red-400">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="leading-relaxed">{errorMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <input
            type="text"
            inputMode={isBackupMode ? 'text' : 'numeric'}
            autoComplete="one-time-code"
            maxLength={isBackupMode ? 10 : 6}
            placeholder={isBackupMode ? 'ABCDEFGHJK' : '000000'}
            value={code}
            onChange={(e) => {
              setCode(isBackupMode ? e.target.value.toUpperCase() : e.target.value.replace(/\D/g, ''));
              setErrorMessage(null);
            }}
            className="w-full text-center text-2xl font-mono tracking-widest px-4 py-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none transition-all"
            autoFocus
          />
        </div>

        <button
          type="submit"
          disabled={isLoading || !code.trim()}
          className="w-full py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl font-semibold text-sm transition-colors flex items-center justify-center gap-2 shadow-sm"
        >
          {isLoading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>확인 중...</span>
            </>
          ) : (
            '인증하기'
          )}
        </button>
      </form>

      <div className="mt-6 pt-4 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-between text-xs">
        <button
          type="button"
          onClick={() => {
            setIsBackupMode(!isBackupMode);
            setCode('');
            setErrorMessage(null);
          }}
          className="text-neutral-500 hover:text-blue-600 dark:hover:text-blue-400 font-medium transition-colors"
        >
          {isBackupMode ? '← OTP 코드로 인증' : '백업코드로 로그인'}
        </button>

        <button
          type="button"
          onClick={handleLogout}
          className="text-neutral-400 hover:text-red-500 flex items-center gap-1 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>로그아웃</span>
        </button>
      </div>
    </div>
  );
}
