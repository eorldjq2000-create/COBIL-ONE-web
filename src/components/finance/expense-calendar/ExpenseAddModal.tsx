"use client";

import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from "@/contexts/LanguageContext";
import { toKstDateString } from "@/lib/kst";
import ModalPortal from "@/components/common/ModalPortal";

interface ExpenseAddModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (expense: {
    title: string;
    category: 'FIXED' | 'VARIABLE';
    amount: number;
    date: string;
    branch: string;
    memo: string;
  }) => Promise<void>;
  isHQAuth: boolean;
  branches: string[];
  defaultBranch: string;
  appUserBranch?: string;
}

export default function ExpenseAddModal({
  isOpen,
  onClose,
  onSubmit,
  isHQAuth,
  branches,
  defaultBranch,
  appUserBranch,
}: ExpenseAddModalProps) {
  const { t } = useLanguage();
  const [form, setForm] = useState({
    title: '',
    category: 'FIXED' as 'FIXED' | 'VARIABLE',
    amount: '',
    date: toKstDateString(),
    branch: defaultBranch,
    memo: ''
  });

  useEffect(() => {
    if (!isHQAuth && appUserBranch) {
      setForm(f => ({ ...f, branch: appUserBranch }));
    } else {
      setForm(f => ({ ...f, branch: defaultBranch }));
    }
  }, [isHQAuth, appUserBranch, defaultBranch, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title || !form.amount || !form.date) {
      toast.error("필수 정보를 모두 입력해 주세요.");
      return;
    }
    await onSubmit({
      title: form.title,
      category: form.category,
      amount: Number(form.amount),
      date: form.date,
      branch: form.branch,
      memo: form.memo || ''
    });
    setForm({
      title: '',
      category: 'FIXED',
      amount: '',
      date: toKstDateString(),
      branch: defaultBranch,
      memo: ''
    });
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 animate-in fade-in">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-md border border-gray-200 dark:border-neutral-800 overflow-hidden">
        <div className="flex items-center justify-between p-5 border-b dark:border-neutral-850">
          <h3 className="font-extrabold text-base text-gray-900 dark:text-white">{t('💰 신규 지출 내역 추가')}</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label htmlFor="expenseaddmodal-setform-p-classname-setform-p-classname-1" className="text-xs text-gray-450 font-bold block mb-1">{t('지출 분류 *')}</label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setForm(p => ({ ...p, category: 'FIXED' }))}
                className={`flex-1 py-2 text-xs font-black rounded-lg border transition ${
                  form.category === 'FIXED' ? 'bg-red-50 border-red-200 text-red-650' : 'border-gray-200 text-gray-500 hover:bg-gray-50'
                }`}
              >{t('🔄 고정 지출 (매월 발생)')}</button>
              <button
                type="button"
                onClick={() => setForm(p => ({ ...p, category: 'VARIABLE' }))}
                className={`flex-1 py-2 text-xs font-black rounded-lg border transition ${
                  form.category === 'VARIABLE' ? 'bg-indigo-50 border-indigo-200 text-indigo-650' : 'border-gray-200 text-gray-500 hover:bg-gray-50'
                }`}
              >{t('⚡ 변동 지출 (일시 발생)')}</button>
            </div>
          </div>

          <div>
            <label htmlFor="expenseaddmodal-setform-p-classname-setform-p-classname-1" className="text-xs text-gray-400 font-bold block mb-1">{t('지출 내역명 *')}</label>
            <input id="expenseaddmodal-setform-p-classname-setform-p-classname-1"
              required
              type="text"
              value={form.title}
              onChange={e => setForm(p => ({ ...p, title: e.target.value }))}
              placeholder={t('예: 사무실 임대료, 주차비')}
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="expenseaddmodal-input-2" className="text-xs text-gray-400 font-bold block mb-1">{t('지출 금액 (원) *')}</label>
              <input id="expenseaddmodal-input-2"
                required
                type="number"
                value={form.amount}
                onChange={e => setForm(p => ({ ...p, amount: e.target.value }))}
                placeholder={t('예: 1100000')}
                className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="expenseaddmodal-input-3" className="text-xs text-gray-400 font-bold block mb-1">{t('지출 발생일 *')}</label>
              <input id="expenseaddmodal-input-3"
                required
                type="date"
                value={form.date}
                onChange={e => setForm(p => ({ ...p, date: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label htmlFor="expenseaddmodal-classname-w-full-px-3-py-2-border-border-gray-300-dark-border-neutral-700-rounded-lg-text-sm-bg-white-dark-bg-neutral-900-text-gray-800-dark-text-white-focus-outline-none-4" className="text-xs text-gray-400 font-bold block mb-1">{t('귀속 지점 *')}</label>
              {isHQAuth ? (
                <select
                  value={form.branch}
                  onChange={e => setForm(p => ({ ...p, branch: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-900 text-gray-800 dark:text-white focus:outline-none"
                >
                  {branches.map(b => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
              ) : (
                <div className="px-3 py-2.5 border border-gray-200 dark:border-neutral-800 rounded-lg bg-neutral-50 dark:bg-neutral-950 text-xs font-bold text-neutral-600 dark:text-neutral-455">
                  {t('소속 지사 고정: [')}{appUserBranch}]
                </div>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="expenseaddmodal-classname-w-full-px-3-py-2-border-border-gray-300-dark-border-neutral-700-rounded-lg-text-sm-bg-white-dark-bg-neutral-900-text-gray-800-dark-text-white-focus-outline-none-4" className="text-xs text-gray-400 font-bold block mb-1">{t('비고 (선택)')}</label>
            <input id="expenseaddmodal-classname-w-full-px-3-py-2-border-border-gray-300-dark-border-neutral-700-rounded-lg-text-sm-bg-white-dark-bg-neutral-900-text-gray-800-dark-text-white-focus-outline-none-4"
              type="text"
              value={form.memo}
              onChange={e => setForm(p => ({ ...p, memo: e.target.value }))}
              placeholder={t('추가 설명 기입')}
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white focus:outline-none"
            />
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2 border border-gray-300 dark:border-neutral-700 rounded-xl text-xs font-bold text-gray-500 hover:bg-gray-50 dark:hover:bg-neutral-800 transition"
            >{t('취소')}</button>
            <button
              type="submit"
              className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition shadow-md shadow-indigo-500/20"
            >{t('지출 등록')}</button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
