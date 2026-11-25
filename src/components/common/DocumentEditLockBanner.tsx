'use client';

import { useEffect, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import { AlertTriangle, Lock, RefreshCw, Unlock } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useRealtimePresence } from '@/hooks/useRealtimePresence';

const NON_LOCKED_PREFIXES = ['/dashboard', '/login', '/register', '/join-company', '/forgot-password', '/verify-email', '/settings/backups'];

function resolveLockResourceKey(cleanPath: string, queryKey: string): string {
  if (!cleanPath || cleanPath === '/' || NON_LOCKED_PREFIXES.some((p) => cleanPath === p || cleanPath.startsWith(`${p}/`))) {
    return '';
  }
  return queryKey ? `${cleanPath}?${queryKey}` : cleanPath;
}

export function DocumentEditLockBanner({
  cleanPath,
  onLockChange,
}: {
  cleanPath: string;
  onLockChange?: (locked: boolean) => void;
}) {
  const { currentUser } = useAuth();
  const { t } = useLanguage();
  const searchParams = useSearchParams();

  const queryKey = useMemo(() => {
    const parts: string[] = [];
    for (const k of ['id', 'docId', 'orderId', 'tab']) {
      const v = searchParams?.get(k);
      if (v) parts.push(`${k}=${v}`);
    }
    return parts.join('&');
  }, [searchParams]);

  const resourceKey = useMemo(() => resolveLockResourceKey(cleanPath, queryKey), [cleanPath, queryKey]);
  const { isLockedByOthers, holder, takenOverBy, busy, takeOverLock } = useRealtimePresence(resourceKey, currentUser);

  const readOnlyBlocked = Boolean(isLockedByOthers && holder);

  useEffect(() => {
    onLockChange?.(readOnlyBlocked);
    return () => onLockChange?.(false);
  }, [readOnlyBlocked, onLockChange]);

  if (!resourceKey || (!readOnlyBlocked && !takenOverBy)) return null;

  if (readOnlyBlocked && holder) {
    return (
      <div
        role="status"
        data-testid="edit-lock-banner"
        className="mx-auto mt-3 w-full max-w-[95%] rounded-2xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-sm"
      >
        <div className="flex items-center gap-2.5 text-sm text-amber-950 dark:text-amber-100">
          <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>
            <strong>{holder.userName}</strong>
            {t('님이 현재 이 문서를 편집 중입니다. 동시 수정을 막기 위해 읽기 전용 보호 상태입니다.')}
          </span>
        </div>
        <button
          type="button"
          data-testid="edit-lock-override-btn"
          disabled={busy}
          onClick={() => {
            void takeOverLock();
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold px-3.5 py-2 transition-colors disabled:opacity-50"
        >
          <Unlock className="w-3.5 h-3.5" />
          {t('무시하고 열기 (편집 가져오기)')}
        </button>
      </div>
    );
  }

  return (
    <div
      role="alert"
      data-testid="edit-lock-taken-banner"
      className="mx-auto mt-3 w-full max-w-[95%] rounded-2xl border border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/60 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-sm"
    >
      <div className="flex items-center gap-2.5 text-sm text-rose-950 dark:text-rose-100">
        <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
        <span>
          <strong>{takenOverBy}</strong>
          {t('님이 편집 잠금을 가져갔습니다. 최신 데이터를 확인하려면 새로고침해 주세요.')}
        </span>
      </div>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold px-3.5 py-2 transition-colors"
      >
        <RefreshCw className="w-3.5 h-3.5" />
        {t('새로고침')}
      </button>
    </div>
  );
}
