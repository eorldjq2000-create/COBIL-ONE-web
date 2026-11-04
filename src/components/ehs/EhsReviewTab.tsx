'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Plus, Award, CheckCircle } from 'lucide-react';
import type { EhsReviewItem } from '@/lib/ehs/types';
import { formatWon, formatKstDate } from './ehsHelpers';

interface EhsReviewTabProps {
  items: EhsReviewItem[];
  onOpenCreate: () => void;
  onSelectReview: (item: EhsReviewItem) => void;
  loading?: boolean;
}

export default function EhsReviewTab({
  items,
  onOpenCreate,
  onSelectReview,
  loading,
}: EhsReviewTabProps) {
  const { t } = useLanguage();

  if (loading) {
    return <div className="p-8 text-center text-sm text-muted-foreground">{t('반기 점검 내역을 불러오는 중...')}</div>;
  }

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'SIGNED':
        return { label: '서명완료', bg: 'bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400' };
      case 'APPROVED':
        return { label: '승인됨', bg: 'bg-blue-100 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400' };
      case 'SUBMITTED':
        return { label: '제출됨', bg: 'bg-purple-100 dark:bg-purple-950/40 text-purple-700 dark:text-purple-400' };
      case 'DRAFT':
      default:
        return { label: '작성중', bg: 'bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400' };
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
            <Award className="w-5 h-5 text-purple-500" />
            <span>{t('경영책임자 반기 점검 기록')}</span>
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">{t('중대재해처벌법 제4조: 반기 1회 이상 안전보건 관리체계 이행 점검 및 대표 서명')}</p>
        </div>
        <button
          type="button"
          onClick={onOpenCreate}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm"
        >
          <Plus className="w-4 h-4" />
          <span>{t('반기 점검 작성')}</span>
        </button>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/50 border-b border-border text-muted-foreground font-medium">
              <tr>
                <th className="px-3.5 py-3">{t('대상 반기')}</th>
                <th className="px-3.5 py-3">{t('점검일자')}</th>
                <th className="px-3.5 py-3">{t('점검자')}</th>
                <th className="px-3.5 py-3">{t('점검요약')}</th>
                <th className="px-3.5 py-3 text-right">{t('안전예산 집행액')}</th>
                <th className="px-3.5 py-3 text-center">{t('서명상태')}</th>
                <th className="px-3.5 py-3 text-right">{t('관리')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-muted-foreground">
                    {t('등록된 반기 점검 기록이 없습니다.')}
                  </td>
                </tr>
              ) : (
                items.map((it) => {
                  const statusBadge = getStatusBadge(it.status);
                  return (
                    <tr key={it.id} className="hover:bg-muted/40 transition-colors">
                      <td className="px-3.5 py-3 font-semibold text-foreground">{it.target_period}</td>
                      <td className="px-3.5 py-3 font-mono text-muted-foreground">{formatKstDate(it.review_date)}</td>
                      <td className="px-3.5 py-3 text-muted-foreground">{it.reviewer_name} ({it.reviewer_rank})</td>
                      <td className="px-3.5 py-3 max-w-xs truncate text-muted-foreground" title={it.summary}>
                        {it.summary}
                      </td>
                      <td className="px-3.5 py-3 text-right font-mono font-medium text-foreground">
                        {formatWon(it.budget_executed_amount)}
                      </td>
                      <td className="px-3.5 py-3 text-center">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold ${statusBadge.bg}`}>
                          {it.status === 'SIGNED' && <CheckCircle className="w-3 h-3" />}
                          <span>{statusBadge.label}</span>
                        </span>
                      </td>
                      <td className="px-3.5 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => onSelectReview(it)}
                          className="px-2.5 py-1 text-xs rounded border border-border bg-background hover:bg-muted font-medium"
                        >
                          {it.status === 'SIGNED' ? t('상세확인') : t('서명/수정')}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
