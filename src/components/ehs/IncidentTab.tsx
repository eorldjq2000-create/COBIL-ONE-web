'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Plus, AlertOctagon } from 'lucide-react';
import type { IncidentEhsItem } from '@/lib/ehs/types';
import { getIncidentTypeBadge, formatKstDate } from './ehsHelpers';

interface IncidentTabProps {
  items: IncidentEhsItem[];
  onOpenCreate: () => void;
  onEdit: (item: IncidentEhsItem) => void;
  loading?: boolean;
}

export default function IncidentTab({
  items,
  onOpenCreate,
  onEdit,
  loading,
}: IncidentTabProps) {
  const { t } = useLanguage();

  if (loading) {
    return <div className="p-8 text-center text-sm text-muted-foreground">{t('사고 보고 내역을 불러오는 중...')}</div>;
  }

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'CLOSED':
        return { label: '종결', bg: 'bg-muted text-muted-foreground' };
      case 'RESOLVED':
        return { label: '조치완료', bg: 'bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400' };
      case 'ACTION_IN_PROGRESS':
        return { label: '조치중', bg: 'bg-blue-100 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400' };
      case 'INVESTIGATING':
        return { label: '원인조사', bg: 'bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400' };
      case 'REPORTED':
      default:
        return { label: '접수', bg: 'bg-purple-100 dark:bg-purple-950/40 text-purple-700 dark:text-purple-400' };
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
            <AlertOctagon className="w-5 h-5 text-red-500" />
            <span>{t('아차사고·사고 보고')}</span>
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">{t('중대재해 예방을 위한 아차사고 및 안전사고 접수·조치 내역')}</p>
        </div>
        <button
          type="button"
          onClick={onOpenCreate}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm"
        >
          <Plus className="w-4 h-4" />
          <span>{t('사고/아차사고 보고')}</span>
        </button>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/50 border-b border-border text-muted-foreground font-medium">
              <tr>
                <th className="px-3.5 py-3">{t('발생일시')}</th>
                <th className="px-3.5 py-3 text-center">{t('사고구분')}</th>
                <th className="px-3.5 py-3">{t('사고명')}</th>
                <th className="px-3.5 py-3">{t('발생장소')}</th>
                <th className="px-3.5 py-3">{t('보고자')}</th>
                <th className="px-3.5 py-3 text-center">{t('진행상태')}</th>
                <th className="px-3.5 py-3 text-right">{t('관리')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-muted-foreground">
                    {t('등록된 사고 보고 내역이 없습니다.')}
                  </td>
                </tr>
              ) : (
                items.map((it) => {
                  const typeBadge = getIncidentTypeBadge(it.incident_type);
                  const statusBadge = getStatusBadge(it.status);
                  return (
                    <tr key={it.id} className="hover:bg-muted/40 transition-colors">
                      <td className="px-3.5 py-3 font-mono text-muted-foreground">{formatKstDate(it.incident_date)}</td>
                      <td className="px-3.5 py-3 text-center">
                        <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold ${typeBadge.bg} ${typeBadge.text}`}>
                          {typeBadge.label}
                        </span>
                      </td>
                      <td className="px-3.5 py-3 font-medium text-foreground">{it.title}</td>
                      <td className="px-3.5 py-3 text-muted-foreground">{it.location}</td>
                      <td className="px-3.5 py-3 text-muted-foreground">{it.reporter_name}</td>
                      <td className="px-3.5 py-3 text-center">
                        <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium ${statusBadge.bg}`}>
                          {statusBadge.label}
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
