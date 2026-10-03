"use client";

import React, { useEffect, useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { CheckSquare, Square, Layers } from 'lucide-react';
import type { ModuleId } from '@/lib/billing/seatTypes';

export interface InviteModuleStepProps {
  selectedModules: string[];
  onChange: (modules: string[]) => void;
  availableModules?: string[];
}

const DEFAULT_MODULES: ModuleId[] = ['core', 'sales', 'finance', 'production', 'hr', 'approval'];

export function InviteModuleStep({
  selectedModules,
  onChange,
  availableModules,
}: InviteModuleStepProps) {
  const { t } = useLanguage();
  const [modules, setModules] = useState<string[]>(availableModules || DEFAULT_MODULES);

  useEffect(() => {
    if (availableModules && availableModules.length > 0) {
      setModules(availableModules);
      return;
    }

    let isMounted = true;
    const loadSeatStatus = async () => {
      try {
        const res = await fetch('/api/company/seat-status');
        if (res.ok) {
          const data = await res.json();
          if (isMounted && data.modules && typeof data.modules === 'object') {
            const activeMods = Object.keys(data.modules).filter((m) => {
              const info = data.modules[m];
              return info && (info.capacity > 0 || info.included > 0 || info.used > 0);
            });
            if (activeMods.length > 0) {
              setModules(activeMods);
              if (selectedModules.length === 0) {
                onChange(activeMods);
              }
            }
          }
        }
      } catch (err) {
        console.warn('Failed to load seat status in InviteModuleStep:', err);
      }
    };

    loadSeatStatus();
    return () => {
      isMounted = false;
    };
  }, [availableModules]);

  const toggleModule = (modId: string) => {
    if (selectedModules.includes(modId)) {
      onChange(selectedModules.filter((id) => id !== modId));
    } else {
      onChange([...selectedModules, modId]);
    }
  };

  const getModuleLabel = (modId: string): string => {
    const labels: Record<string, string> = {
      sales: t('영업'),
      finance: t('회계'),
      production: t('생산'),
      hr: t('인사'),
      approval: t('전자결재'),
      scm: t('SCM'),
      qms: t('QMS'),
      core: t('기본'),
    };
    return labels[modId] || modId;
  };

  return (
    <div className="bg-neutral-50 dark:bg-neutral-950 p-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-2">
      <div className="flex items-center justify-between">
        <label className="font-bold text-neutral-800 dark:text-neutral-100 flex items-center gap-1.5 text-xs">
          <Layers className="w-3.5 h-3.5 text-blue-600" />
          <span>{t('배정할 모듈')}</span>
          <span className="text-rose-500">*</span>
        </label>
        <span className="text-[11px] text-neutral-400 dark:text-neutral-500">
          {t('이번 배치 전체에 적용')}
        </span>
      </div>

      <div className="flex flex-wrap gap-2 pt-1">
        {modules.map((modId) => {
          const isSelected = selectedModules.includes(modId);
          return (
            <button
              key={modId}
              type="button"
              onClick={() => toggleModule(modId)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all min-h-[38px] ${
                isSelected
                  ? 'bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800 shadow-sm'
                  : 'bg-white text-neutral-600 border border-neutral-200 hover:bg-neutral-100 dark:bg-neutral-900 dark:text-neutral-400 dark:border-neutral-800'
              }`}
            >
              {isSelected ? (
                <CheckSquare className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              ) : (
                <Square className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
              )}
              <span>{getModuleLabel(modId)}</span>
            </button>
          );
        })}
      </div>

      {selectedModules.length === 0 && (
        <p className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">
          {t('최소 1개 이상의 모듈을 선택해야 합니다.')}
        </p>
      )}
    </div>
  );
}

export default InviteModuleStep;
