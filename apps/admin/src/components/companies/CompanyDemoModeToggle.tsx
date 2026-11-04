"use client"

import React, { useState, useEffect } from 'react';
import { Clapperboard } from 'lucide-react';
import { auth } from '@/lib/firebase';
import { toast } from 'sonner';

interface CompanyDemoModeToggleProps {
  companyCode: string;
  companyName: string;
}

export default function CompanyDemoModeToggle({
  companyCode,
  companyName,
}: CompanyDemoModeToggleProps) {
  const [isDemoMode, setIsDemoMode] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  useEffect(() => {
    let isMounted = true;
    async function fetchDemoMode() {
      try {
        const token = await auth.currentUser?.getIdToken();
        const res = await fetch(
          `/api/admin/feature-flags?company_code=${encodeURIComponent(companyCode)}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );
        if (res.ok) {
          const data = await res.json();
          if (isMounted) {
            setIsDemoMode(!!data.isDemoMode);
          }
        }
      } catch {
        // network or server error fallback
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    if (companyCode) {
      fetchDemoMode();
    } else {
      setIsLoading(false);
    }

    return () => {
      isMounted = false;
    };
  }, [companyCode]);

  const handleToggle = async (next: boolean) => {
    const confirmed = window.confirm(
      `${companyName} 의 데모 모드를 ${next ? '켭' : '끕'}니다. 계속할까요?`
    );
    if (!confirmed) return;

    setIsSaving(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/admin/feature-flags', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          company_code: companyCode,
          isDemoMode: next,
        }),
      });

      if (!res.ok) {
        if (res.status === 403) {
          toast.error('최고관리자만 바꿀 수 있습니다.');
        } else {
          toast.error('데모 모드 변경 중 오류가 발생했습니다.');
        }
        return;
      }

      setIsDemoMode(next);
      toast.success(next ? '데모 모드가 켜졌습니다.' : '데모 모드가 꺼졌습니다.');
    } catch {
      toast.error('데모 모드 변경 중 오류가 발생했습니다.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="bg-white dark:bg-neutral-900 p-4 rounded-xl border border-neutral-200/70 dark:border-neutral-800 flex items-center justify-between">
      <div className="space-y-0.5">
        <div className="flex items-center gap-1.5">
          <Clapperboard className="w-4 h-4 text-amber-500" />
          <span className="font-bold text-xs text-neutral-800 dark:text-neutral-200">
            데모 회사 지정 — 이 회사 화면에 샘플 데이터가 섞여 보입니다
          </span>
        </div>
        <p className="text-[11px] text-neutral-500">
          {isLoading
            ? '상태 확인 중...'
            : isDemoMode
            ? '현재 데모 모드가 켜져 있습니다.'
            : '현재 데모 모드가 꺼져 있습니다.'}
        </p>
      </div>

      <button
        type="button"
        disabled={isLoading || isSaving}
        onClick={() => handleToggle(!isDemoMode)}
        aria-pressed={isDemoMode}
        aria-label="데모 모드 토글"
        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none disabled:opacity-50 ${
          isDemoMode ? 'bg-amber-400' : 'bg-neutral-300 dark:bg-neutral-700'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
            isDemoMode ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}
