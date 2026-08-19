"use client";

import React, { useState } from 'react';
import { X, DollarSign } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { useQuickExpenseSubmit } from '@/hooks/useQuickExpenseSubmit';
import { toast } from 'sonner';

interface QuickModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function MobileQuickExpenseModal({ isOpen, onClose }: QuickModalProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const { submitting, submitExpenseDraft } = useQuickExpenseSubmit();
  const [amount, setAmount] = useState('');
  const [memo, setMemo] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount || !appUser?.company_code) return;

    try {
      await submitExpenseDraft(appUser.company_code, appUser.user_name || "사용자", Number(amount), memo);
      toast.success(t('지출 전표 및 전자결재 Draft 기안이 적재되었습니다.'));
      onClose();
    } catch (err) {
      console.error(err);
      toast.error(t('등록에 실패했습니다.'));
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
      <div className="w-full max-w-sm bg-[#121318] text-white rounded-3xl border border-white/10 p-6 space-y-4 shadow-2xl">
        <div className="flex justify-between items-center border-b border-white/10 pb-3">
          <h3 className="font-bold text-sm flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-emerald-400" />
            {t('간이 지출전표 & 결재 기안')}
          </h3>
          <button onClick={onClose} aria-label={t('닫기')} className="p-1 text-neutral-400 hover:text-white"><X className="w-5 h-5" /></button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div>
            <label htmlFor="mobilequickexpensemodal-input-1" className="text-neutral-400 block mb-1 font-bold">{t('지출 금액 (원)')}</label>
            <input id="mobilequickexpensemodal-input-1"
              type="number"
              value={amount}
              onChange={e => setAmount(e.target.value)}
              placeholder="0"
              className="w-full p-3 bg-neutral-900 border border-white/10 rounded-xl text-white font-black text-lg outline-none focus:border-emerald-500"
              required
            />
          </div>

          <div>
            <label htmlFor="mobilequickexpensemodal-input-2" className="text-neutral-400 block mb-1 font-bold">{t('사용 용도 및 메모')}</label>
            <input id="mobilequickexpensemodal-input-2"
              type="text"
              value={memo}
              onChange={e => setMemo(e.target.value)}
              placeholder={t('예: 점심 식대, 택시비')}
              className="w-full p-3 bg-neutral-900 border border-white/10 rounded-xl text-white outline-none focus:border-emerald-500"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl shadow-lg transition-colors mt-2"
          >
            {submitting ? t('원자적 기안 생성 중...') : t('전표 & 결재 기안 제출')}
          </button>
        </form>
      </div>
    </div>
  );
}
