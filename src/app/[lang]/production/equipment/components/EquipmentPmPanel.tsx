'use client';

import React, { useState, useMemo } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useV2List } from '@/hooks/v2/useV2List';
import EquipmentPmModal from './EquipmentPmModal';
import {
  EquipmentPmItemLike,
  sortByUrgency,
  statusLabelKey,
} from './equipmentPm.logic';
import { Wrench, Calendar } from 'lucide-react';

interface MaintenancePlanRow {
  id?: string;
  equipment_id?: string;
  tooling_id?: string;
  cycle_type: string;
  cycle_value: string;
  next_due_at?: string;
  status?: string;
}

interface EquipmentRow {
  id: string;
  code: string;
  name: string;
}

export default function EquipmentPmPanel() {
  const { t } = useLanguage();
  const { data: plansData, loading: plansLoading, refetch } = useV2List<MaintenancePlanRow>('maintenance-plans');
  const { data: equipData, loading: equipLoading } = useV2List<EquipmentRow>('equipment');

  const [selectedEq, setSelectedEq] = useState<EquipmentPmItemLike | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const loading = plansLoading || equipLoading;

  const equipments: EquipmentPmItemLike[] = useMemo(() => {
    const eqMap = new Map((equipData || []).map((e: EquipmentRow) => [e.id, e.name || e.code]));
    return (plansData || []).map((p: MaintenancePlanRow): EquipmentPmItemLike => {
      const nextDate = p.next_due_at ? p.next_due_at.slice(0, 10) : null;
      const isOverdue = nextDate ? new Date(nextDate) < new Date() : false;
      return {
        equipment_id: p.equipment_id,
        equipment_name: eqMap.get(p.equipment_id || '') || p.equipment_id,
        scheduled: true,
        next_pm_date: nextDate,
        evaluation: {
          status: isOverdue ? 'OVERDUE' : 'NORMAL',
          is_overdue: isOverdue,
        },
      };
    });
  }, [plansData, equipData]);

  const handleOpenModal = (eq: EquipmentPmItemLike) => {
    setSelectedEq(eq);
    setIsModalOpen(true);
  };

  const renderBadge = (key: string) => {
    switch (key) {
      case 'OVERDUE': return <span className="px-2 py-0.5 rounded text-xs font-semibold bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-400">{t('기한 초과')}</span>;
      case 'DUE_SOON': return <span className="px-2 py-0.5 rounded text-xs font-semibold bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400">{t('점검 임박')}</span>;
      case 'NORMAL': return <span className="px-2 py-0.5 rounded text-xs font-semibold bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400">{t('정상')}</span>;
      default: return <span className="px-2 py-0.5 rounded text-xs font-semibold bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400">{t('미등록')}</span>;
    }
  };

  const sortedList = sortByUrgency(equipments);

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-sm space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-bold text-base text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
          <Calendar className="w-5 h-5 text-emerald-600" />
          {t('예방보전 관리')}
        </h3>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-500 dark:text-neutral-400 text-xs font-semibold">
              <th className="px-3 py-2">{t('설비명')}</th>
              <th className="px-3 py-2">{t('마지막 보전일')}</th>
              <th className="px-3 py-2">{t('다음 보전일 / 타수')}</th>
              <th className="px-3 py-2">{t('상태')}</th>
              <th className="px-3 py-2">{t('메시지')}</th>
              <th className="px-3 py-2 text-right">{t('작업')}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={6} className="py-8 text-center text-neutral-400">{t('불러오는 중...')}</td></tr>
            ) : sortedList.length === 0 ? (
              <tr><td colSpan={6} className="py-8 text-center text-neutral-400">{t('등록된 예방보전 데이터가 없습니다.')}</td></tr>
            ) : (
              sortedList.map((eq) => (
                <tr key={eq.equipment_id} className="border-b border-neutral-100 dark:border-neutral-800/60 hover:bg-neutral-50/50 dark:hover:bg-neutral-800/30">
                  <td className="px-3 py-2.5 font-medium text-neutral-900 dark:text-neutral-100">{eq.equipment_name || eq.equipment_id}</td>
                  <td className="px-3 py-2.5 text-xs text-neutral-600 dark:text-neutral-400">{eq.last_maintenance_date || '-'}</td>
                  <td className="px-3 py-2.5 text-xs text-neutral-600 dark:text-neutral-400">
                    <div>{eq.next_pm_date || '-'}</div>
                    {eq.evaluation?.shots_remaining !== undefined && <div className="text-[11px] text-neutral-400">{eq.evaluation.shots_remaining} shots</div>}
                  </td>
                  <td className="px-3 py-2.5">{renderBadge(statusLabelKey(eq))}</td>
                  <td className="px-3 py-2.5 text-xs text-neutral-500 dark:text-neutral-400 max-w-xs truncate">{eq.evaluation?.message || '-'}</td>
                  <td className="px-3 py-2.5 text-right">
                    <button type="button" onClick={() => handleOpenModal(eq)} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900 rounded-md hover:opacity-90 transition-opacity">
                      <Wrench className="w-3 h-3" />{t('보전 완료 기록')}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {isModalOpen && selectedEq && (
        <EquipmentPmModal
          selectedEq={selectedEq}
          onClose={() => setIsModalOpen(false)}
          onSaved={() => { setIsModalOpen(false); refetch(); }}
        />
      )}
    </div>
  );
}
