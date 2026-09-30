import React, { useState } from 'react';
import { XCircle, HelpCircle } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from '@/components/common/ModalPortal';

interface JournalEntryExtensionModalProps {
  onClose: () => void;
  onConfirm: (count: number) => void;
}

export default function JournalEntryExtensionModal({ onClose, onConfirm }: JournalEntryExtensionModalProps) {
  const { t } = useLanguage();
  const [extensionCount, setExtensionCount] = useState(1);

  const getDiscountRate = (count: number) => {
    if (count >= 100) return 0.3;
    if (count >= 50) return 0.2;
    if (count >= 10) return 0.1;
    return 0;
  };

  const handleConfirm = () => {
    onConfirm(extensionCount);
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-6 relative">
        <button onClick={onClose} className="absolute top-4 right-4 text-gray-400 hover:text-gray-600">
          <XCircle className="w-6 h-6" />
        </button>
        <h3 className="text-xl font-bold text-gray-900 dark:text-white">{t('영수증 보관 기한 연장')}</h3>
        <div className="space-y-4">
          <div>
            <label htmlFor="journalentryextensionmodal-input-101" className="text-sm font-bold text-gray-700 dark:text-gray-300">{t('연장할 건수 (건당 +6개월)')}</label>
            <div className="mt-2 flex items-center gap-4">
              <input id="journalentryextensionmodal-input-101" 
                type="number" 
                min="1" 
                value={extensionCount} 
                onChange={e => setExtensionCount(parseInt(e.target.value) || 1)}
                className="w-full px-4 py-2 border rounded-xl dark:bg-neutral-800 dark:border-neutral-700 text-gray-900 dark:text-white"
              />
              <div className="group relative">
                <HelpCircle className="w-5 h-5 text-gray-400 cursor-help" />
                <div className="absolute right-0 bottom-full mb-2 w-64 bg-gray-900 text-white text-xs p-3 rounded-lg opacity-0 group-hover:opacity-100 transition pointer-events-none z-10">
                  {t('1건당 100코인(6개월). 10건 이상 10%할인, 50건 이상 20%할인, 100건 이상 30%할인이 적용됩니다.')}
                </div>
              </div>
            </div>
          </div>
          <div className="bg-gray-50 dark:bg-neutral-800 p-4 rounded-xl space-y-2 text-sm">
            <div className="flex justify-between text-gray-500">
              <span>{t('기본 요금:')}</span>
              <span>{extensionCount * 100} 코인</span>
            </div>
            {getDiscountRate(extensionCount) > 0 && (
              <div className="flex justify-between text-emerald-600 font-bold">
                <span>{t('대량 연장 할인:')} ({getDiscountRate(extensionCount) * 100}%)</span>
                <span>-{extensionCount * 100 * getDiscountRate(extensionCount)} 코인</span>
              </div>
            )}
            <div className="flex justify-between text-lg font-black text-gray-900 dark:text-white border-t border-gray-200 dark:border-neutral-700 pt-2 mt-2">
              <span>{t('최종 결제 코인:')}</span>
              <span>{extensionCount * 100 * (1 - getDiscountRate(extensionCount))} 코인</span>
            </div>
          </div>
        </div>
        <button 
          onClick={handleConfirm}
          className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold transition"
        >
          {t('코인 결제 및 연장하기')}
        </button>
      </div>
    </div>
    </ModalPortal>
  );
}
