'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Plus, ShieldAlert } from 'lucide-react';
import type { RiskAssessmentItem } from '@/lib/ehs/types';
import { getRiskLevelBadge, getCountermeasureBadge, formatKstDate } from './ehsHelpers';

interface RiskAssessmentTabProps {
  items: RiskAssessmentItem[];
  onOpenCreate: () => void;
  onEdit: (item: RiskAssessmentItem) => void;
  loading?: boolean;
}

export default function RiskAssessmentTab({
  items,
  onOpenCreate,
  onEdit,
  loading,
}: RiskAssessmentTabProps) {
  const { t } = useLanguage();

  if (loading) {
    return <div className="p-8 text-center text-sm text-muted-foreground">{t('위험성 평가 내역을 불러오는 중...')}</div>;
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-emerald-500" />
            <span>{t('위험성 평가 목록')}</span>
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">{t('작업장별 유해·위험요인 식별 및 개선대책 관리')}</p>
        </div>
        <button
          type="button"
          onClick={onOpenCreate}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm"
        >
          <Plus className="w-4 h-4" />
          <span>{t('위험성 평가 등록')}</span>
        </button>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/50 border-b border-border text-muted-foreground font-medium">
              <tr>
                <th className="px-3.5 py-3">{t('작업장/공정')}</th>
                <th className="px-3.5 py-3">{t('위험요인')}</th>
                <th className="px-3.5 py-3 text-center">{t('위험도')}</th>
                <th className="px-3.5 py-3">{t('개선대책')}</th>
                <th className="px-3.5 py-3 text-center">{t('대책상태')}</th>
                <th className="px-3.5 py-3">{t('이행목표일')}</th>
                <th className="px-3.5 py-3">{t('재평가예정일')}</th>
                <th className="px-3.5 py-3 text-right">{t('관리')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-muted-foreground">
                    {t('등록된 위험성 평가 내역이 없습니다.')}
                  </td>
                </tr>
              ) : (
                items.map((it) => {
                  const badge = getRiskLevelBadge(it.risk_level);
                  const cmBadge = getCountermeasureBadge(it.countermeasure_status);
                  return (
                    <tr key={it.id} className="hover:bg-muted/40 transition-colors">
                      <td className="px-3.5 py-3 font-medium text-foreground">{it.workplace}</td>
                      <td className="px-3.5 py-3 max-w-xs truncate text-muted-foreground" title={it.risk_factor}>
                        {it.risk_factor}
                      </td>
                      <td className="px-3.5 py-3 text-center">
                        <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold ${badge.bg} ${badge.text}`}>
                          {badge.label} ({it.risk_level})
                        </span>
                      </td>
                      <td className="px-3.5 py-3 max-w-xs truncate text-muted-foreground" title={it.countermeasure || '-'}>
                        {it.countermeasure || '-'}
                      </td>
                      <td className="px-3.5 py-3 text-center">
                        <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium ${cmBadge.bg} ${cmBadge.text}`}>
                          {cmBadge.label}
                        </span>
                      </td>
                      <td className="px-3.5 py-3 text-muted-foreground">{formatKstDate(it.action_due_date)}</td>
                      <td className="px-3.5 py-3 text-muted-foreground font-mono">{formatKstDate(it.reassessment_date)}</td>
                      <td className="px-3.5 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => onEdit(it)}
                          className="px-2.5 py-1 text-xs rounded border border-border bg-background hover:bg-muted font-medium"
                        >
                          {t('수정')}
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
