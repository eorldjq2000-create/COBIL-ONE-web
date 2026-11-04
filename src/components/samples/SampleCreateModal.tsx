'use client';

import React from 'react';
import { X, Plus, CheckCircle2 } from 'lucide-react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import SampleItemRow from './SampleItemRow';
import { useSampleCreateForm } from './useSampleCreateForm';

interface SampleCreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export default function SampleCreateModal({ isOpen, onClose, onSuccess }: SampleCreateModalProps) {
  const { t } = useLanguage();
  const {
    formData,
    setFormData,
    errorText,
    isSubmitting,
    handleAddItem,
    handleRemoveItem,
    handleItemChange,
    handleSubmit,
  } = useSampleCreateForm(onSuccess, onClose);

  if (!isOpen) return null;

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm overflow-y-auto">
        <div className="bg-white dark:bg-neutral-900 rounded-xl shadow-xl border border-neutral-200 dark:border-neutral-800 w-full max-w-xl max-h-[90vh] flex flex-col">
          <div className="px-5 py-3 border-b border-neutral-200 dark:border-neutral-800 flex justify-between items-center">
            <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100">{t('샘플 요청')}</h3>
            <button onClick={onClose} className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200">
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-3 text-xs flex-1">
            {errorText && (
              <div className="p-2.5 text-rose-700 bg-rose-50 border border-rose-200 rounded-lg dark:bg-rose-950/50 dark:text-rose-400">
                {errorText}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">{t('고객사명')} *</label>
                <input
                  type="text"
                  required
                  placeholder={t('고객사')}
                  value={formData.client_name}
                  onChange={(e) => setFormData({ ...formData, client_name: e.target.value })}
                  className="w-full px-3 py-1.5 border rounded-lg bg-neutral-50 dark:bg-neutral-800 border-neutral-300 dark:border-neutral-700"
                />
              </div>
              <div>
                <label className="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">{t('영업 기회명')}</label>
                <input
                  type="text"
                  placeholder={t('영업 기회')}
                  value={formData.opportunity_name}
                  onChange={(e) => setFormData({ ...formData, opportunity_name: e.target.value, opportunity_id: e.target.value ? (formData.opportunity_id || 'OPP-AUTO') : '' })}
                  className="w-full px-3 py-1.5 border rounded-lg bg-neutral-50 dark:bg-neutral-800 border-neutral-300 dark:border-neutral-700"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">{t('마감일')}</label>
                <input
                  type="date"
                  value={formData.due_date}
                  onChange={(e) => setFormData({ ...formData, due_date: e.target.value })}
                  className="w-full px-3 py-1.5 border rounded-lg bg-neutral-50 dark:bg-neutral-800 border-neutral-300 dark:border-neutral-700"
                />
              </div>
              <div>
                <label className="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">{t('출고')} {t('창고')}</label>
                <input
                  type="text"
                  value={formData.warehouse_id}
                  onChange={(e) => setFormData({ ...formData, warehouse_id: e.target.value })}
                  className="w-full px-3 py-1.5 border rounded-lg bg-neutral-50 dark:bg-neutral-800 border-neutral-300 dark:border-neutral-700"
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between items-center mb-1.5">
                <label className="font-semibold text-neutral-700 dark:text-neutral-300">{t('품목')} *</label>
                <button type="button" onClick={handleAddItem} className="inline-flex items-center gap-1 text-blue-600 hover:underline">
                  <Plus className="w-3.5 h-3.5" />
                  {t('품목 추가')}
                </button>
              </div>
              <div className="space-y-2">
                {formData.items.map((it, idx) => (
                  <SampleItemRow
                    key={idx}
                    item={it}
                    index={idx}
                    canRemove={formData.items.length > 1}
                    onChange={handleItemChange}
                    onRemove={handleRemoveItem}
                  />
                ))}
              </div>
            </div>

            <div>
              <label className="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">{t('메모')}</label>
              <textarea
                rows={2}
                placeholder={t('비고')}
                value={formData.notes}
                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                className="w-full px-3 py-1.5 border rounded-lg bg-neutral-50 dark:bg-neutral-800 border-neutral-300 dark:border-neutral-700"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
              <button type="button" onClick={onClose} className="px-3.5 py-1.5 border rounded-lg text-neutral-600 dark:text-neutral-300">
                {t('취소')}
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg inline-flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                {t('등록')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
