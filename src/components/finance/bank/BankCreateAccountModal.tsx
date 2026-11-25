'use client';

import React, { useState } from 'react';
import { Landmark } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import { v2AuthFetch } from '@/lib/v2/authFetch';

interface BankCreateAccountModalProps {
  onCreated: () => Promise<void>;
  onClose: () => void;
}

const inputCls = 'w-full p-2 border border-neutral-200 dark:border-neutral-700 rounded-lg bg-transparent';
const BANK_LIST = ['KB국민은행', '신한은행', '우리은행', '하나은행', 'IBK기업은행'];
const BANK_CODES: Record<string, string> = {
  'KB국민은행': '004',
  '신한은행': '088',
  '우리은행': '020',
  '하나은행': '081',
  'IBK기업은행': '003',
};

export default function BankCreateAccountModal({ onCreated, onClose }: BankCreateAccountModalProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [form, setForm] = useState({ bankName: 'KB국민은행', accNo: '', alias: '', initBal: '0' });
  const [submitting, setSubmitting] = useState(false);

  const updateForm = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.accNo.trim()) return toast.error(t('계좌번호를 입력해주세요.'));
    try {
      setSubmitting(true);
      const cleanAcc = form.accNo.replace(/\D/g, '');
      let v2Success = false;
      try {
        const v2Res = await v2AuthFetch('/api/v2/finance/bank-cards', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(appUser?.company_code ? { 'x-company-id': appUser.company_code } : {}),
            'Idempotency-Key': crypto.randomUUID(),
          },
          body: JSON.stringify({
            action: 'REGISTER_ACCOUNT',
            bank_code: BANK_CODES[form.bankName] || '004',
            account_number: cleanAcc,
          }),
        });
        if (v2Res.ok) {
          v2Success = true;
        }
      } catch {
        /* proceed to fallback */
      }

      if (!v2Success) {
        const res = await v2AuthFetch('/api/v2/r/bank-accounts', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(appUser?.company_code ? { 'x-company-id': appUser.company_code } : {}),
            'Idempotency-Key': crypto.randomUUID(),
          },
          body: JSON.stringify({
            bank_code: BANK_CODES[form.bankName] || '004',
            masked_account: cleanAcc.length >= 4 ? `****${cleanAcc.slice(-4)}` : '****',
            currency_code: 'KRW',
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          const msg = typeof json.error === 'string' ? json.error : json.error?.message || t('계좌 등록에 실패했습니다.');
          throw new Error(msg);
        }
      }

      toast.success(t('신규 계좌가 성공적으로 등록되었습니다.'));
      await onCreated();
      onClose();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm space-y-3">
      <div className="font-bold text-xs flex items-center gap-2">
        <Landmark className="w-4 h-4 text-blue-600" />
        {t('신규 법인 계좌 등록')}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2 text-xs">
        <div>
          <label className="block text-neutral-500 mb-0.5">{t('은행명')}</label>
          <select value={form.bankName} onChange={(e) => updateForm('bankName', e.target.value)} className={inputCls}>
            {BANK_LIST.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-neutral-500 mb-0.5">{t('계좌번호')}</label>
          <input type="text" value={form.accNo} placeholder="123-456-789012" className={inputCls} onChange={(e) => updateForm('accNo', e.target.value)} />
        </div>
        <div>
          <label className="block text-neutral-500 mb-0.5">{t('계좌 별칭')}</label>
          <input type="text" value={form.alias} placeholder={t('법인 주계좌')} className={inputCls} onChange={(e) => updateForm('alias', e.target.value)} />
        </div>
        <div>
          <label className="block text-neutral-500 mb-0.5">{t('시작 잔액 (원)')}</label>
          <input type="number" value={form.initBal} placeholder="0" className={inputCls} onChange={(e) => updateForm('initBal', e.target.value)} />
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className="px-3 py-1.5 border border-neutral-200 dark:border-neutral-700 font-bold text-xs rounded-lg">
          {t('닫기')}
        </button>
        <button type="submit" disabled={submitting} className="px-4 py-1.5 bg-blue-600 text-white font-bold text-xs rounded-lg">
          {submitting ? t('등록 중...') : t('계좌 등록')}
        </button>
      </div>
    </form>
  );
}
