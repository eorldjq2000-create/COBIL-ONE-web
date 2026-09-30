"use client";

import React, { useState, useEffect } from 'react';
import { X, Edit3 } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { OfflineSyncEngine, PendingTransaction } from '@/lib/offline/OfflineSyncEngine';
import { toast } from 'sonner';
import ModalPortal from '@/components/common/ModalPortal';

interface OfflineItemEditModalProps {
  item: PendingTransaction | null;
  onClose: () => void;
  onUpdated: () => void;
}

export default function OfflineItemEditModal({ item, onClose, onUpdated }: OfflineItemEditModalProps) {
  const { t } = useLanguage();
  const [memo, setMemo] = useState('');
  const [amount, setAmount] = useState('');

  useEffect(() => {
    if (item) {
      setMemo(item.docData?.memo || item.docData?.material_code || '');
      setAmount(String(item.docData?.amount || item.docData?.quantity || ''));
    }
  }, [item]);

  if (!item) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const updatedData: any = {};
    if ('amount' in item.docData) updatedData.amount = Number(amount) || 0;
    if ('quantity' in item.docData) updatedData.quantity = Number(amount) || 1;
    if ('memo' in item.docData) updatedData.memo = memo;
    if ('material_code' in item.docData) updatedData.material_code = memo;

    OfflineSyncEngine.updateItem(item.id, updatedData);
    toast.success(t('오프라인 항목이 성공적으로 수정되었습니다.'));
    onUpdated();
    onClose();
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-[#121318] text-white rounded-3xl border border-white/10 p-6 space-y-4 shadow-2xl">
        <div className="flex justify-between items-center border-b border-white/10 pb-3">
          <h3 className="font-bold text-sm flex items-center gap-2">
            <Edit3 className="w-4 h-4 text-blue-400" />
            {t('오프라인 내역 핀셋 수정')}
          </h3>
          <button onClick={onClose} aria-label={t('닫기')} className="p-1 text-neutral-400 hover:text-white"><X className="w-5 h-5" /></button>
        </div>

        <form onSubmit={handleSave} className="space-y-3 text-xs">
          <div>
            <label htmlFor="offlineitemeditmodal-input-1" className="text-neutral-400 block mb-1 font-bold">{t('항목 식별 ID')}</label>
            <input id="offlineitemeditmodal-input-1" type="text" value={item.id} disabled className="w-full p-2.5 bg-neutral-900/60 border border-white/5 rounded-xl text-neutral-400 font-mono" />
          </div>

          <div>
            <label htmlFor="offlineitemeditmodal-input-2" className="text-neutral-400 block mb-1 font-bold">{t('금액 / 수량')}</label>
            <input id="offlineitemeditmodal-input-2" type="number" value={amount} onChange={e => setAmount(e.target.value)} className="w-full p-3 bg-neutral-900 border border-white/10 rounded-xl text-white font-bold outline-none focus:border-blue-500" required />
          </div>

          <div>
            <label htmlFor="offlineitemeditmodal-input-3" className="text-neutral-400 block mb-1 font-bold">{t('내용 / 메모 / 자재코드')}</label>
            <input id="offlineitemeditmodal-input-3" type="text" value={memo} onChange={e => setMemo(e.target.value)} className="w-full p-3 bg-neutral-900 border border-white/10 rounded-xl text-white outline-none focus:border-blue-500" required />
          </div>

          <button type="submit" className="w-full py-3 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl shadow-lg transition-colors mt-2">{t('수정 사항 저장')}</button>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
