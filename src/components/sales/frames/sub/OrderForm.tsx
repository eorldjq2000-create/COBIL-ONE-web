"use client";

import React from 'react';
import { Plus } from 'lucide-react';
import GooDropdown from "@/components/ui/GooDropdown";
import { useLanguage } from "@/contexts/LanguageContext";

interface OrderFormProps {
  form: {
    client: string;
    title: string;
    amount: string;
    memo: string;
    type: "SALE" | "PURCHASE";
  };
  setForm: React.Dispatch<React.SetStateAction<{
    client: string;
    title: string;
    amount: string;
    memo: string;
    type: "SALE" | "PURCHASE";
  }>>;
  clients: any[];
  isSubmitting: boolean;
  handleCreateSalesOrder: (e: React.FormEvent) => Promise<void>;
  onClose?: () => void;
}

export default function OrderForm({
  form,
  setForm,
  clients,
  isSubmitting,
  handleCreateSalesOrder,
  onClose
}: OrderFormProps) {
    const { t } = useLanguage();
  const clientOptions = [
    { label: '거래처 선택...', value: '' },
    ...clients.map(c => ({ label: c.name, value: c.id }))
  ];

  return (
    <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm w-full max-w-xl mx-auto flex flex-col max-h-[85vh] md:max-h-full">
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-base font-extrabold text-neutral-800 dark:text-white flex items-center gap-2">
          <Plus className="w-5 h-5 text-indigo-600" />
          {t('신규 수주 / 발주 거래 등록')}</h2>
      </div>
      <div className="overflow-y-auto no-scrollbar flex-1 pr-1">
        <form onSubmit={handleCreateSalesOrder} className="space-y-4">
          <div className="flex gap-4">
            <label className="flex items-center gap-1.5 cursor-pointer font-bold text-sm text-neutral-800 dark:text-neutral-200">
              <input type="radio" name="type" checked={form.type === 'SALE'} onChange={() => setForm(p => ({ ...p, type: 'SALE' }))} className="text-indigo-600" /> {t('매출(수주)')}</label>
            <label className="flex items-center gap-1.5 cursor-pointer font-bold text-sm text-neutral-800 dark:text-neutral-200">
              <input type="radio" name="type" checked={form.type === 'PURCHASE'} onChange={() => setForm(p => ({ ...p, type: 'PURCHASE' }))} className="text-indigo-600" /> {t('매입(발주)')}</label>
          </div>
          <div>
            <span className="block text-xs font-bold text-neutral-500 mb-1.5">{t('거래처 *')}</span>
            <GooDropdown 
              options={clientOptions}
              value={form.client}
              onChange={(val) => {
                const sel = clients.find(c => c.id === val);
                setForm((p: any) => ({ ...p, client: val, client_name: sel ? sel.name : val }));
              }}
              placeholder={t('거래처를 선택하세요')}
            />
          </div>
          <div>
            <label htmlFor="sales-order-title" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('적요 *')}</label>
            <input id="sales-order-title"
              required
              type="text"
              placeholder={t('예: 6월 원자재 납품 건')}
              value={form.title}
              onChange={e => setForm(p => ({ ...p, title: e.target.value }))}
              className="w-full p-2.5 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/50 text-neutral-800 dark:text-white"
            />
          </div>
          <div>
            <label htmlFor="sales-order-amount" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('금액 *')}</label>
            <input id="sales-order-amount"
              required
              type="number"
              placeholder={t('원 단위 입력')}
              value={form.amount}
              onChange={e => setForm(p => ({ ...p, amount: e.target.value }))}
              className="w-full p-2.5 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/50 text-right text-neutral-800 dark:text-white"
            />
          </div>
          <div>
            <label htmlFor="sales-order-memo" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('메모')}</label>
            <textarea id="sales-order-memo"
              placeholder={t('추가 세부 사항 기재')}
              value={form.memo}
              onChange={e => setForm(p => ({ ...p, memo: e.target.value }))}
              className="w-full p-2.5 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/50 h-24 resize-none text-neutral-800 dark:text-white"
            />
          </div>
          <button type="submit" disabled={isSubmitting} className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-lg mt-2 transition">
            {isSubmitting ? "등록 중..." : "등록 완료"}
          </button>
        </form>
      </div>
    </div>
  );
}
