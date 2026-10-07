'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useApiClient } from '@/lib/apiClient';
import { toKstDateString } from '@/lib/kst';
import ModalPortal from '@/components/common/ModalPortal';
import { toast } from 'sonner';
import {
  EquipmentPmItemLike,
  EquipmentPmForm,
  sortByUrgency,
  statusLabelKey,
  validatePmForm,
} from './equipmentPm.logic';
import { Wrench, Calendar, X, Loader2 } from 'lucide-react';

export default function EquipmentPmPanel() {
  const { t } = useLanguage();
  const apiFetch = useApiClient();
  const [equipments, setEquipments] = useState<EquipmentPmItemLike[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedEq, setSelectedEq] = useState<EquipmentPmItemLike | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form, setForm] = useState<EquipmentPmForm>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadPmList = useCallback(async () => {
    try {
      setLoading(true);
      const res = await apiFetch('/api/production/pm');
      const data = await res.json();
      if (data.success && Array.isArray(data.equipments)) setEquipments(data.equipments);
    } catch {
      toast.error(t('예방보전 목록을 불러오지 못했습니다.'));
    } finally {
      setLoading(false);
    }
  }, [apiFetch, t]);

  useEffect(() => { loadPmList(); }, [loadPmList]);

  const handleOpenModal = (eq: EquipmentPmItemLike) => {
    setSelectedEq(eq);
    const anyEq = eq as Record<string, unknown>;
    setForm({
      equipment_id: eq.equipment_id,
      performed_date: toKstDateString(),
      technician_name: '',
      cost: '',
      downtime_minutes: '',
      interval_type: (anyEq.pm_interval_type as string) || 'DAYS',
      interval_value: String(anyEq.pm_interval_value || 90),
      description: '',
    });
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors = validatePmForm(form, toKstDateString());
    if (errors.length > 0) {
      if (errors.includes('PERFORMED_DATE_IN_FUTURE')) toast.error(t('점검일은 오늘 이후일 수 없습니다.'));
      else if (errors.includes('INVALID_PERFORMED_DATE_VALUE')) toast.error(t('실재하지 않는 날짜입니다.'));
      else toast.error(t('입력값을 확인해 주세요.'));
      return;
    }
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      const res = await apiFetch('/api/production/pm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          equipment_id: form.equipment_id,
          performed_date: form.performed_date,
          technician_name: form.technician_name,
          cost: form.cost ? Number(form.cost) : 0,
          downtime_minutes: form.downtime_minutes ? Number(form.downtime_minutes) : 0,
          description: form.description,
          interval_type: form.interval_type || 'DAYS',
          interval_value: Number(form.interval_value || 90),
        }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(t('보전 기록이 저장되었습니다.'));
        setIsModalOpen(false);
        loadPmList();
      } else {
        toast.error(data.error || t('보전 기록 저장에 실패했습니다.'));
      }
    } catch {
      toast.error(t('보전 기록 저장에 실패했습니다.'));
    } finally {
      setIsSubmitting(false);
    }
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
      {isModalOpen && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-md shadow-xl overflow-hidden">
              <div className="flex items-center justify-between p-4 border-b border-neutral-200 dark:border-neutral-800">
                <div className="font-bold text-sm text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                  <Wrench className="w-4 h-4 text-emerald-600" />
                  <span>{t('보전 완료 기록')} ({selectedEq?.equipment_name})</span>
                </div>
                <button type="button" onClick={() => setIsModalOpen(false)} className="p-1 rounded-lg text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"><X className="w-4 h-4" /></button>
              </div>
              <form onSubmit={handleSubmit} className="p-4 space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">{t('수행일')}</label>
                    <input type="date" required value={form.performed_date || ''} onChange={(e) => setForm({ ...form, performed_date: e.target.value })} className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">{t('담당자')}</label>
                    <input type="text" value={form.technician_name || ''} onChange={(e) => setForm({ ...form, technician_name: e.target.value })} className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">{t('비용')}</label>
                    <input type="number" min="0" value={form.cost ?? ''} onChange={(e) => setForm({ ...form, cost: e.target.value })} className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">{t('정지 시간(분)')}</label>
                    <input type="number" min="0" value={form.downtime_minutes ?? ''} onChange={(e) => setForm({ ...form, downtime_minutes: e.target.value })} className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">{t('주기 유형')}</label>
                    <select value={form.interval_type || 'DAYS'} onChange={(e) => setForm({ ...form, interval_type: e.target.value as 'DAYS' | 'SHOTS' })} className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800">
                      <option value="DAYS">{t('일자(DAYS)')}</option>
                      <option value="SHOTS">{t('타수(SHOTS)')}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">{t('주기 값')}</label>
                    <input type="number" min="1" required value={form.interval_value ?? ''} onChange={(e) => setForm({ ...form, interval_value: e.target.value })} className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">{t('내용')}</label>
                  <textarea rows={2} maxLength={500} value={form.description || ''} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800" />
                </div>
                <div className="flex justify-end gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
                  <button type="button" disabled={isSubmitting} onClick={() => setIsModalOpen(false)} className="px-3 py-1.5 text-xs font-medium rounded-lg text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800">{t('취소')}</button>
                  <button type="submit" disabled={isSubmitting} className="px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 flex items-center gap-1.5">
                    {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    {isSubmitting ? t('저장 중...') : t('저장')}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
