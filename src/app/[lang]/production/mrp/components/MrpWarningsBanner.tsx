"use client";

import React from 'react';
import { AlertTriangle, AlertCircle } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { buildWarnings, MrpFlags, WarningKind } from './mrpView.logic';

interface MrpWarningsBannerProps {
  flags?: MrpFlags | null;
  cycleItems?: string[] | null;
}

export default function MrpWarningsBanner({ flags, cycleItems }: MrpWarningsBannerProps) {
  const { t } = useLanguage();
  const warnings = buildWarnings(flags, cycleItems);

  if (warnings.length === 0) {
    return null;
  }

  const getWarningTitle = (kind: WarningKind): string => {
    switch (kind) {
      case 'CYCLE':
        return t('순환 BOM 참조가 감지되었습니다.');
      case 'UNMATCHED':
        return t('재고 매칭에 실패한 품목이 있습니다.');
      case 'PO_TRUNCATED':
        return t('열린 발주 목록이 최대치를 초과하여 일부 잘렸습니다.');
      case 'VENDOR':
        return t('거래처가 지정되지 않은 자재가 있습니다.');
      case 'LEADTIME':
        return t('기본 리드타임으로 추정된 자재가 있습니다.');
      default:
        return '';
    }
  };

  return (
    <div className="p-4 bg-amber-500/10 border border-amber-500/20 rounded-2xl space-y-2 text-xs">
      <div className="flex items-center gap-2 font-bold text-amber-700 dark:text-amber-400">
        <AlertTriangle className="w-4 h-4 shrink-0" />
        <span>{t('MRP 연산 주의사항')} ({warnings.length})</span>
      </div>
      <div className="space-y-1.5 pt-1">
        {warnings.map((w) => {
          const title = getWarningTitle(w.kind);
          const preview = w.items.slice(0, 5);
          const extra = w.items.length - preview.length;

          return (
            <div
              key={w.kind}
              className="flex flex-wrap items-center gap-2 text-slate-700 dark:text-neutral-300"
            >
              <span className="font-semibold flex items-center gap-1 text-amber-800 dark:text-amber-300">
                <AlertCircle className="w-3.5 h-3.5" />
                {title}
              </span>
              {w.items.length > 0 && (
                <span className="text-[11px] text-neutral-500 dark:text-neutral-400 font-mono">
                  [{preview.join(', ')}
                  {extra > 0 && (
                    <span> {t('외')} {extra}{t('건')}</span>
                  )}
                  ]
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
