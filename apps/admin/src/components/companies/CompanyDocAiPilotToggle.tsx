"use client";

import React, { useState, useEffect } from 'react';
import { Bot } from 'lucide-react';
import { auth } from '@/lib/firebase';
import { toast } from 'sonner';

interface CompanyDocAiPilotToggleProps {
  companyCode: string;
  companyName: string;
}

export default function CompanyDocAiPilotToggle({
  companyCode,
  companyName,
}: CompanyDocAiPilotToggleProps) {
  const [isPilot, setIsPilot] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  useEffect(() => {
    let isMounted = true;
    async function fetchPilot() {
      try {
        const token = await auth.currentUser?.getIdToken();
        const res = await fetch(
          `/api/admin/feature-flags?company_code=${encodeURIComponent(companyCode)}&flag=docAiPilot`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );
        if (res.ok) {
          const data = await res.json();
          if (isMounted) {
            setIsPilot(!!data.docAiPilot);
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
      fetchPilot();
    } else {
      setIsLoading(false);
    }

    return () => {
      isMounted = false;
    };
  }, [companyCode]);

  const handleToggle = async (next: boolean) => {
    const confirmed = window.confirm(
      `${companyName} 의 사내 문서 AI 시범을 ${next ? '켭' : '끕'}니다. 계속할까요?`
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
          docAiPilot: next,
        }),
      });

      if (!res.ok) {
        if (res.status === 403) {
          toast.error('최고관리자만 바꿀 수 있습니다');
        } else {
          toast.error('시범 설정 변경 중 오류가 발생했습니다');
        }
        return;
      }

      setIsPilot(next);
      toast.success(next ? '시범 회사가 설정되었습니다.' : '시범 회사가 해제되었습니다.');
    } catch {
      toast.error('시범 설정 변경 중 오류가 발생했습니다');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="bg-white dark:bg-neutral-900 p-4 rounded-xl border border-neutral-200/70 dark:border-neutral-800 flex items-center justify-between">
      <div className="space-y-0.5">
        <div className="flex items-center gap-1.5">
          <Bot className="w-4 h-4 text-blue-500" />
          <span className="font-bold text-xs text-neutral-800 dark:text-neutral-200">
            사내 문서 AI 시범 회사 — 이 회사에서 문서 AI 동의 화면이 열립니다
          </span>
        </div>
        <p className="text-[11px] text-neutral-500">
          {isLoading
            ? '상태 확인 중...'
            : isPilot
            ? '현재 사내 문서 AI 시범 회사로 지정되어 있습니다.'
            : '현재 사내 문서 AI 시범 회사가 아닙니다.'}
        </p>
      </div>

      <button
        type="button"
        disabled={isLoading || isSaving}
        onClick={() => handleToggle(!isPilot)}
        aria-pressed={isPilot}
        aria-label="사내 문서 AI 시범 토글"
        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none disabled:opacity-50 ${
          isPilot ? 'bg-blue-600' : 'bg-neutral-300 dark:bg-neutral-700'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
            isPilot ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}
