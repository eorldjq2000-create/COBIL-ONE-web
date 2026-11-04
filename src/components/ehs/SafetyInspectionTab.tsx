'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Plus, CheckSquare } from 'lucide-react';
import type { SafetyInspectionItem } from '@/lib/ehs/types';
import { formatKstDate } from './ehsHelpers';

interface SafetyInspectionTabProps {
  items: SafetyInspectionItem[];
  onOpenCreate: () => void;
  onEdit: (item: SafetyInspectionItem) => void;
  loading?: boolean;
}

export default function SafetyInspectionTab({
  items,
  onOpenCreate,
  onEdit,
  loading,
}: SafetyInspectionTabProps) {
  const { t } = useLanguage();

  if (loading) {
    return <div className="p-8 text-center text-sm text-muted-foreground">{t('안전점검 내역을 불러오는 중...')}</div>;
  }

  const getResultBadge = (result: string) => {
    switch (result) {
      case 'PASS':
        return { label: '양호', bg: 'bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400' };
      case 'ACTION_NEEDED':
        return { label: '시정필요', bg: 'bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400' };
      case 'FAIL':
      default:
        return { label: '불합격', bg: 'bg-red-100 dark:bg-red-950/40 text-red-700 dark:text-red-400' };
    }
  };

  const getTypeLabel = (type: string) => {
    switch (type) {
      case 'SPECIAL': return '특별점검';
      case 'DAILY': return '일상점검';
      case 'SEASONAL': return '계절점검';
      case 'REGULAR':
      default: return '정기점검';
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
            <CheckSquare className="w-5 h-5 text-blue-500" />
            <span>{t('안전점검 체크리스트')}</span>
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">{t('정기·일상 시설 및 공정 안전점검 기록 관리')}</p>
        </div>
        <button
          type="button"
          onClick={onOpenCreate}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm"
        >
          <Plus className="w-4 h-4" />
          <span>{t('안전점검 등록')}</span>
        </button>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/50 border-b border-border text-muted-foreground font-medium">
              <tr>
                <th className="px-3.5 py-3">{t('점검일자')}</th>
                <th className="px-3.5 py-3">{t('점검구분')}</th>
                <th className="px-3.5 py-3">{t('점검명')}</th>
                <th className="px-3.5 py-3">{t('점검구역')}</th>
                <th className="px-3.5 py-3">{t('점검자')}</th>
                <th className="px-3.5 py-3 text-center">{t('점검결과')}</th>
                <th className="px-3.5 py-3 text-right">{t('관리')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-muted-foreground">
                    {t('등록된 안전점검 내역이 없습니다.')}
                  </td>
                </tr>
              ) : (
                items.map((it) => {
                  const badge = getResultBadge(it.result);
                  return (
                    <tr key={it.id} className="hover:bg-muted/40 transition-colors">
                      <td className="px-3.5 py-3 font-mono text-muted-foreground">{formatKstDate(it.inspection_date)}</td>
                      <td className="px-3.5 py-3 text-muted-foreground">{getTypeLabel(it.inspection_type)}</td>
                      <td className="px-3.5 py-3 font-medium text-foreground">{it.title}</td>
                      <td className="px-3.5 py-3 text-muted-foreground">{it.target_area}</td>
                      <td className="px-3.5 py-3 text-muted-foreground">{it.inspector_name}</td>
                      <td className="px-3.5 py-3 text-center">
                        <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold ${badge.bg}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-3.5 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => onEdit(it)}
                          className="px-2.5 py-1 text-xs rounded border border-border bg-background hover:bg-muted font-medium"
                        >
                          {t('상세/수정')}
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
