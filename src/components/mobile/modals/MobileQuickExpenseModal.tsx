"use client";

import React, { useState } from 'react';
import { X, DollarSign } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/lib/firebase';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { toast } from 'sonner';

interface QuickModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function MobileQuickExpenseModal({ isOpen, onClose }: QuickModalProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [amount, setAmount] = useState('');
  const [memo, setMemo] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount || !appUser?.company_code) return;
    setSubmitting(true);

    try {
      const docId = `EXP-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`;
      await setDoc(doc(db, "Companies", appUser.company_code, "Expenses", docId), {
        id: docId,
        amount: Number(amount),
        memo: memo.trim() || "모바일 간이 지출전표",
        submittedBy: appUser.user_name || "사용자",
        created_at: serverTimestamp(),
        status: "대기중"
      });

      toast.success(t('지출 전표가 성공적으로 등록되었습니다.'));
      onClose();
    } catch (err) {
      console.error(err);
      toast.error(t('등록에 실패했습니다.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
      <div className="w-full max-w-sm bg-[#121318] text-white rounded-3xl border border-white/10 p-6 space-y-4 shadow-2xl animate-in slide-in-from-bottom duration-200">
        <div className="flex justify-between items-center border-b border-white/10 pb-3">
          <h3 className="font-bold text-sm flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-emerald-400" />
            {t('간이 지출전표 입력')}
          </h3>
          <button onClick={onClose} className="p-1 text-neutral-400 hover:text-white"><X className="w-5 h-5" /></button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div>
            <label className="text-neutral-400 block mb-1 font-bold">{t('지출 금액 (원)')}</label>
            <input
              type="number"
              value={amount}
              onChange={e => setAmount(e.target.value)}
              placeholder="0"
              className="w-full p-3 bg-neutral-900 border border-white/10 rounded-xl text-white font-black text-lg outline-none focus:border-emerald-500"
              required
            />
          </div>

          <div>
            <label className="text-neutral-400 block mb-1 font-bold">{t('사용 용도 및 메모')}</label>
            <input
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
            {submitting ? t('등록 중...') : t('전표 제출하기')}
          </button>
        </form>
      </div>
    </div>
  );
}
