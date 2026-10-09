"use client";

import React, { useEffect } from 'react';
import { X, Save } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from "@/components/common/ModalPortal";
import CollectionFxFields from './CollectionFxFields';
import { computeKrwAmount } from './fxCollection.logic';

interface CollectionFormModalProps {
  colForm: any;
  setColForm: React.Dispatch<React.SetStateAction<any>>;
  clients: any[];
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  isSubmitting: boolean;
}

export default function CollectionFormModal({
  colForm, setColForm, clients, onClose, onSubmit, isSubmitting
}: CollectionFormModalProps) {
    const { t } = useLanguage();
    const isFx = Boolean(colForm?.is_fx);

    useEffect(() => {
      if (isFx) {
        const calculated = computeKrwAmount(
          colForm?.currency || 'USD',
          Number(colForm?.foreign_amount),
          Number(colForm?.settlement_rate)
        );
        const nextAmount = calculated != null ? String(calculated) : '';
        if (colForm?.amount !== nextAmount) {
          setColForm((prev: any) => ({ ...prev, amount: nextAmount }));
        }
      }
    }, [isFx, colForm?.currency, colForm?.foreign_amount, colForm?.settlement_rate]);
  return (
    <ModalPortal>
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white dark:bg-neutral-900 rounded-xl shadow-xl w-full max-w-md overflow-hidden flex flex-col max-h-[90dvh]">
        
        {/* Header */}
        <div className="px-5 py-4 border-b border-gray-100 dark:border-neutral-800 flex justify-between items-center shrink-0">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white">{t('수금 등록')}</h2>
          <button onClick={onClose} className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <form id="collection-form" onSubmit={onSubmit} className="p-5 overflow-y-auto flex-1 space-y-4">
          <div className="space-y-1">
            <label htmlFor="collectionformmodal-select-1" className="text-xs font-bold text-gray-700 dark:text-gray-300">
              {t('거래처')}<span className="text-red-500">*</span>
            </label>
            <select
              id="collectionformmodal-select-1"
              value={colForm.client_id || colForm.client || ''}
              onChange={e => {
                const selectedVal = e.target.value;
                const matched = clients.find(c => (c.id ? c.id === selectedVal : c.name === selectedVal));
                setColForm({
                  ...colForm,
                  client_id: matched?.id || selectedVal,
                  client: matched?.name || selectedVal,
                });
              }}
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700
                rounded-lg text-sm bg-white dark:bg-neutral-800 focus:ring-2 focus:ring-blue-500 dark:text-white"
              required
            >
              <option value="">{t('선택하세요')}</option>
              {clients.map(c => (
                <option key={c.id || c.name} value={c.id || c.name}>{c.name}</option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="collectionformmodal-input-2" className="text-xs font-bold text-gray-700 dark:text-gray-300">{t('수금일자')}<span className="text-red-500">*</span></label>
            <input id="collectionformmodal-input-2"
              type="date"
              value={colForm.date}
              onChange={e => setColForm({ ...colForm, date: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-800 focus:ring-2 focus:ring-blue-500 dark:text-white"
              required
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="collectionformmodal-select-3" className="text-xs font-bold text-gray-700 dark:text-gray-300">{t('수단')}<span className="text-red-500">*</span></label>
            <select id="collectionformmodal-select-3"
              value={colForm.method}
              onChange={e => setColForm({ ...colForm, method: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-800 focus:ring-2 focus:ring-blue-500 dark:text-white"
              required
            >
              <option value={t('통장입금')}>{t('통장입금')}</option>
              <option value={t('어음')}>{t('어음')}</option>
              <option value={t('현금')}>{t('현금')}</option>
              <option value={t('카드')}>{t('카드')}</option>
              <option value={t('기타')}>{t('기타')}</option>
            </select>
          </div>

          <CollectionFxFields colForm={colForm} setColForm={setColForm} t={t} />

          <div className="space-y-1">
            <label htmlFor="collectionformmodal-input-4" className="text-xs font-bold text-gray-700 dark:text-gray-300">{t('금액 (원)')}<span className="text-red-500">*</span></label>
            <input id="collectionformmodal-input-4"
              type="number"
              value={colForm.amount}
              onChange={e => setColForm({ ...colForm, amount: e.target.value })}
              placeholder="0"
              readOnly={isFx}
              className={`w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-800 focus:ring-2 focus:ring-blue-500 dark:text-white ${isFx ? 'bg-gray-100 dark:bg-neutral-900 cursor-not-allowed text-gray-500' : ''}`}
              required
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="collectionformmodal-textarea-5" className="text-xs font-bold text-gray-700 dark:text-gray-300">{t('메모')}</label>
            <textarea id="collectionformmodal-textarea-5"
              value={colForm.memo}
              onChange={e => setColForm({ ...colForm, memo: e.target.value })}
              placeholder={t('참고사항')}
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-800 min-h-[80px] focus:ring-2 focus:ring-blue-500 dark:text-white"
            />
          </div>
        </form>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-gray-100 dark:border-neutral-800 bg-gray-50 dark:bg-neutral-900 flex justify-end gap-2 shrink-0">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm font-medium text-gray-600 dark:text-gray-300 bg-white dark:bg-neutral-800 border border-gray-300 dark:border-neutral-700 rounded-lg hover:bg-gray-50 dark:hover:bg-neutral-700 transition-colors">
            {t('취소')}</button>
          <button 
            type="submit" 
            form="collection-form"
            disabled={isSubmitting} 
            className="px-4 py-2 flex items-center gap-2 text-sm font-bold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50"
          >
            {isSubmitting ? '처리중...' : <><Save className="w-4 h-4" /> {t('등록하기')}</>}
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
