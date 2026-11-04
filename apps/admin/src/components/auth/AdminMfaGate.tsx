"use client";

import React from 'react';
import { usePathname } from 'next/navigation';
import { auth } from '@/lib/firebase';
import { signOut } from 'firebase/auth';
import { useAdminMfa } from '@/hooks/useAdminMfa';
import { MfaCodeForm } from '@/components/auth/MfaCodeForm';
import { MfaEnrollPanel } from '@/components/auth/MfaEnrollPanel';
import { Package, AlertTriangle, AlertCircle, ShieldAlert, ArrowRight } from 'lucide-react';
import Link from 'next/link';

export function AdminMfaGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { status, isLoading, error, uiState, refreshStatus } = useAdminMfa();
  const [isEnrolling, setIsEnrolling] = React.useState(false);

  React.useEffect(() => {
    if (uiState === 'enroll') {
      setIsEnrolling(true);
    }
  }, [uiState]);

  const isAuthRoute = pathname === '/login' || pathname === '/forgot-password';
  if (isAuthRoute) {
    return <>{children}</>;
  }

  if (uiState === 'not_configured') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-neutral-50 dark:bg-black p-4 text-center">
        <AlertTriangle className="w-14 h-14 text-amber-500 mb-4" />
        <h1 className="text-xl font-bold text-gray-900 dark:text-white mb-2">관리자 2차인증 설정 필요</h1>
        <p className="text-neutral-500 dark:text-neutral-400 max-w-md text-sm leading-relaxed mb-6">
          관리자 2차인증 서버 설정(ADMIN_MFA_ENCRYPTION_SECRET)이 누락되었습니다. 개발 담당에게 알려주세요.
        </p>
        <button
          onClick={() => signOut(auth)}
          className="px-4 py-2 bg-neutral-200 dark:bg-neutral-800 hover:bg-neutral-300 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 rounded-lg text-sm font-medium transition-colors"
        >
          로그아웃
        </button>
      </div>
    );
  }

  if (uiState === 'locked') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-neutral-50 dark:bg-black p-4 text-center">
        <ShieldAlert className="w-14 h-14 text-red-500 mb-4" />
        <h1 className="text-xl font-bold text-gray-900 dark:text-white mb-2">계정 일시 잠김</h1>
        <p className="text-neutral-500 dark:text-neutral-400 max-w-md text-sm leading-relaxed mb-6">
          10회 실패로 15분간 잠겼습니다. 15분 이후 다시 시도해 주세요.
        </p>
        <button
          onClick={() => signOut(auth)}
          className="px-4 py-2 bg-neutral-200 dark:bg-neutral-800 hover:bg-neutral-300 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 rounded-lg text-sm font-medium transition-colors"
        >
          로그아웃
        </button>
      </div>
    );
  }

  // Backup code display protection: keep MfaEnrollPanel mounted until user confirms "저장했음" and clicks 완료
  if (isEnrolling || uiState === 'enroll') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-neutral-50 dark:bg-black p-4">
        <MfaEnrollPanel
          onComplete={async () => {
            setIsEnrolling(false);
            await refreshStatus();
          }}
          showLogout={true}
        />
      </div>
    );
  }

  if (uiState === 'challenge') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-neutral-50 dark:bg-black p-4">
        <MfaCodeForm onSuccess={refreshStatus} onLogout={() => signOut(auth)} />
      </div>
    );
  }

  if (uiState === 'loading' || (isLoading && !status && !error)) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-neutral-50 dark:bg-black">
        <Package className="w-12 h-12 text-blue-500 animate-bounce mb-4" />
        <p className="text-neutral-500 font-medium animate-pulse text-sm">2차 인증 상태를 확인 중입니다...</p>
      </div>
    );
  }

  if (uiState === 'error') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-neutral-50 dark:bg-black p-4 text-center">
        <AlertCircle className="w-14 h-14 text-red-500 mb-4" />
        <h1 className="text-xl font-bold text-gray-900 dark:text-white mb-2">인증 상태 확인 실패</h1>
        <p className="text-neutral-500 dark:text-neutral-400 max-w-md text-sm leading-relaxed mb-6">
          {error || '2차 인증 상태를 확인하는 중 오류가 발생했습니다.'}
        </p>
        <div className="flex gap-3">
          <button
            onClick={() => refreshStatus()}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium transition-colors"
          >
            다시 시도
          </button>
          <button
            onClick={() => signOut(auth)}
            className="px-4 py-2 bg-neutral-200 dark:bg-neutral-800 hover:bg-neutral-300 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 rounded-lg text-sm font-medium transition-colors"
          >
            로그아웃
          </button>
        </div>
      </div>
    );
  }

  if (uiState !== 'ok' && uiState !== 'grace') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-neutral-50 dark:bg-black p-4 text-center">
        <AlertCircle className="w-14 h-14 text-red-500 mb-4" />
        <h1 className="text-xl font-bold text-gray-900 dark:text-white mb-2">인증 상태 확인 실패</h1>
        <p className="text-neutral-500 dark:text-neutral-400 max-w-md text-sm leading-relaxed mb-6">
          2차 인증 확인에 실패했습니다.
        </p>
        <button
          onClick={() => refreshStatus()}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium transition-colors"
        >
          다시 시도
        </button>
      </div>
    );
  }

  const msLeft = status?.grace?.msLeft ?? 0;
  const daysLeft = Math.max(1, Math.ceil(msLeft / 86400000));
  const loginsLeft = status?.grace?.loginsLeft ?? 0;

  return (
    <>
      {uiState === 'grace' && (
        <aside aria-label="2차인증 유예 안내" className="w-full bg-amber-500 text-neutral-900 px-4 py-2.5 text-xs font-semibold flex items-center justify-between shadow-sm sticky top-0 z-50">
          <div className="flex items-center gap-2 mx-auto md:mx-0">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              2차인증 등록까지 {daysLeft}일 또는 로그인 {loginsLeft}회 남았습니다.
            </span>
          </div>
          <Link
            href="/security"
            className="hidden md:inline-flex items-center gap-1 px-3 py-1 bg-neutral-900 text-white rounded-lg hover:bg-neutral-800 transition-colors text-[11px]"
          >
            지금 등록 <ArrowRight className="w-3 h-3" />
          </Link>
        </aside>
      )}
      {children}
    </>
  );
}
