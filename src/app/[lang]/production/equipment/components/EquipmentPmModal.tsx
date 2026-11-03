'use client';

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useApiClient } from '@/lib/apiClient';
import { toKstDateString } from '@/lib/kst';
import ModalPortal from '@/components/common/ModalPortal';
import { toast } from 'sonner';
import { EquipmentPmItemLike, EquipmentPmForm, validatePmForm } from './equipmentPm.logic';
import { Wrench, X, Loader2 } from 'lucide-react';

/** 설비 보전 완료 기록 입력·저장 모달 */
interface Props {
  selectedEq: EquipmentPmItemLike;
  onClose: () => void;
  onSaved: () => void;
}

function initialForm(eq: EquipmentPmItemLike): EquipmentPmForm {
  const anyEq = eq as Record<string, unknown>;
  return {
    equipment_id: eq.equipment_id,
    performed_date: toKstDateString(),
    technician_name: '',
    cost: '',
    downtime_minutes: '',
    interval_type: (anyEq.pm_interval_type as string) || 'DAYS',
    interval_value: String(anyEq.pm_interval_value || 90),
    description: '',
  } as EquipmentPmForm;
}

export default function EquipmentPmModal({ selectedEq, onClose, onSaved }: Props) {
  const { t } = useLanguage();
  const apiFetch = useApiClient();
  const [form, setForm] = useState<EquipmentPmForm>(() => initialForm(selectedEq));
  const [isSubmitting, setIsSubmitting] = useState(false);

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
        onSaved();
      } else {
        toast.error(data.error || t('보전 기록 저장에 실패했습니다.'));
      }
    } catch {
      toast.error(t('보전 기록 저장에 실패했습니다.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
        <ModalPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-md shadow-xl overflow-hidden">
              <div className="flex items-center justify-between p-4 border-b border-neutral-200 dark:border-neutral-800">
                <div className="font-bold text-sm text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                  <Wrench className="w-4 h-4 text-emerald-600" />
                  <span>{t('보전 완료 기록')} ({selectedEq.equipment_name})</span>
                </div>
                <button type="button" onClick={onClose} className="p-1 rounded-lg text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"><X className="w-4 h-4" /></button>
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
                  <button type="button" disabled={isSubmitting} onClick={onClose} className="px-3 py-1.5 text-xs font-medium rounded-lg text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800">{t('취소')}</button>
                  <button type="submit" disabled={isSubmitting} className="px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 flex items-center gap-1.5">
                    {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    {isSubmitting ? t('저장 중...') : t('저장')}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </ModalPortal>
  );
}
