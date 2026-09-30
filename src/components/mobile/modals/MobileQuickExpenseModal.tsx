"use client";

import React, { useState, useEffect } from 'react';
import { X, DollarSign } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';
import { useQuickExpenseSubmit } from '@/hooks/useQuickExpenseSubmit';
import { ACCOUNT_CHART } from '@/lib/finance/accountChart';
import { DepartmentSelect } from '@/components/finance/budget/DepartmentSelect';
import R2Uploader from '@/components/common/R2Uploader';
import { toKstDateString } from '@/lib/kst';
import { toast } from 'sonner';

interface QuickModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function MobileQuickExpenseModal({ isOpen, onClose }: QuickModalProps) {
  const { t } = useLanguage();
  const { submitting, submitExpenseDraft } = useQuickExpenseSubmit();
  const todayStr = toKstDateString();

  const [amount, setAmount] = useState('');
  const [memo, setMemo] = useState('');
  const [accountCode, setAccountCode] = useState('848');
  const [date, setDate] = useState(todayStr);
  const [departmentId, setDepartmentId] = useState('');
  const [receiptUrl, setReceiptUrl] = useState('');
  const [policyQuickExpense, setPolicyQuickExpense] = useState<{ single_max: number; monthly_max: number } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    fetch('/api/finance/budget/policy')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.policy?.quick_expense) setPolicyQuickExpense(data.policy.quick_expense);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [isOpen]);

  if (!isOpen) return null;

  const expenseAccounts = ACCOUNT_CHART.filter((acc) => acc.category === '비용' && acc.code.startsWith('8'));
  const formatAmount = (n: number) => n >= 10000 && n % 10000 === 0 ? `${n / 10000}만 원` : `${n.toLocaleString('ko-KR')}원`;

  const getGuideText = () => {
    if (!policyQuickExpense) return '';
    const { single_max, monthly_max } = policyQuickExpense;
    if (single_max === 0 || monthly_max === 0) return t('모든 간이지출은 결재로 올라갑니다.');
    return t('{single} 이하·이번 달 {monthly}까지는 결재 없이 바로 등록됩니다.')
      .replace('{single}', formatAmount(single_max)).replace('{monthly}', formatAmount(monthly_max));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount || !receiptUrl || submitting) return;

    try {
      const result = await submitExpenseDraft({
        amount: Number(amount), memo, receipt_url: receiptUrl,
        account_code: accountCode, date, department_id: departmentId || undefined,
      });

      const msg = result.mode === 'DIRECT' ? t('등록됐습니다(재무 사후 검토)') : t('기준을 넘어 지출결의서 결재로 올렸습니다');
      if (result.budget && (result.budget.level === 'NOTIFY' || result.budget.level === 'WARN')) {
        const pctStr = result.budget.projected_pct != null ? ` (${result.budget.projected_pct.toFixed(1)}%)` : '';
        const warnText = result.budget.level === 'WARN' ? t('예산 초과 예정') : t('예산 한도 주의');
        toast.warning(`${msg}\n${warnText}${pctStr}`);
      } else {
        toast.success(msg);
      }

      onClose();
      setAmount(''); setMemo(''); setReceiptUrl(''); setAccountCode('848'); setDate(todayStr); setDepartmentId('');
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || t('간이지출 등록에 실패했습니다.'));
    }
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
      <div className="w-full max-w-sm bg-[#121318] text-white rounded-3xl border border-white/10 p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center border-b border-white/10 pb-3">
          <h3 className="font-bold text-sm flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-emerald-400" />
            {t('간이지출')}
          </h3>
          <button onClick={onClose} aria-label={t('닫기')} className="p-1 text-neutral-400 hover:text-white"><X className="w-5 h-5" /></button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div>
            <label htmlFor="mqe-amount" className="text-neutral-400 block mb-1 font-bold">{t('지출 금액 (원)')} *</label>
            <input id="mqe-amount" type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" className="w-full p-3 bg-neutral-900 border border-white/10 rounded-xl text-white font-black text-lg outline-none focus:border-emerald-500" required />
          </div>

          <div>
            <label htmlFor="mqe-memo" className="text-neutral-400 block mb-1 font-bold">{t('사용 용도 및 메모')}</label>
            <input id="mqe-memo" type="text" maxLength={200} value={memo} onChange={(e) => setMemo(e.target.value)} placeholder={t('예: 점심 식대, 택시비')} className="w-full p-3 bg-neutral-900 border border-white/10 rounded-xl text-white outline-none focus:border-emerald-500" />
          </div>

          <div>
            <label htmlFor="mqe-account" className="text-neutral-400 block mb-1 font-bold">{t('계정')}</label>
            <select id="mqe-account" value={accountCode} onChange={(e) => setAccountCode(e.target.value)} className="w-full p-3 bg-neutral-900 border border-white/10 rounded-xl text-white outline-none focus:border-emerald-500 text-xs">
              {expenseAccounts.map((acc) => (<option key={acc.code} value={acc.code} className="text-gray-800 dark:text-neutral-200">{acc.code} - {acc.name}</option>))}
            </select>
          </div>

          <div>
            <label htmlFor="mqe-date" className="text-neutral-400 block mb-1 font-bold">{t('사용일 *')}</label>
            <input id="mqe-date" type="date" required max={todayStr} value={date} onChange={(e) => setDate(e.target.value)} className="w-full p-3 bg-neutral-900 border border-white/10 rounded-xl text-white outline-none focus:border-emerald-500 text-xs" />
          </div>

          <DepartmentSelect value={departmentId} onChange={setDepartmentId} labelClassName="text-neutral-400 block mb-1 font-bold" selectClassName="w-full p-3 bg-neutral-900 border border-white/10 rounded-xl text-white outline-none focus:border-emerald-500 text-xs" />

          <div>
            <label className="text-neutral-400 block mb-1 font-bold">{t('영수증 *')}</label>
            <R2Uploader onUploadSuccess={(url) => setReceiptUrl(url)} />
            {receiptUrl && (<p className="text-[11px] text-emerald-400 font-bold mt-1 truncate">✓ {t('첨부 완료')}</p>)}
          </div>

          {policyQuickExpense && (
            <div className="text-[11px] text-neutral-400 p-2.5 bg-white/5 rounded-xl">{getGuideText()}</div>
          )}

          <button type="submit" disabled={submitting || !receiptUrl || !amount || Number(amount) <= 0} className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-500 disabled:bg-neutral-800 disabled:text-neutral-500 text-white font-bold rounded-xl shadow-lg transition-colors mt-2">
            {submitting ? t('등록 중...') : t('등록')}
          </button>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
