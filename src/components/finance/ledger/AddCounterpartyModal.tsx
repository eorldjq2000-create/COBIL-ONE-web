"use client";

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { X, Building2 } from 'lucide-react';
import ModalPortal from '@/components/common/ModalPortal';

interface AddCounterpartyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (p: { client_name: string; contact?: string; email?: string; business_number?: string }) => Promise<void>;
}

export function AddCounterpartyModal({ isOpen, onClose, onSubmit }: AddCounterpartyModalProps) {
  const { t } = useLanguage();
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [email, setEmail] = useState('');
  const [bizNo, setBizNo] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError(t('거래처명을 입력해주세요.'));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({
        client_name: name.trim(),
        contact: contact.trim() || undefined,
        email: email.trim() || undefined,
        business_number: bizNo.trim() || undefined,
      });
      setName('');
      setContact('');
      setEmail('');
      setBizNo('');
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t('거래처 등록 실패'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-xl">
        <div className="flex items-center justify-between pb-3 border-b border-neutral-200 dark:border-neutral-800">
          <div className="flex items-center gap-2">
            <Building2 className="w-5 h-5 text-blue-500" />
            <h3 className="font-extrabold text-base text-neutral-900 dark:text-white">{t('신규 거래처 등록')}</h3>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500">
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="p-3 text-xs font-bold text-rose-600 bg-rose-50 dark:bg-rose-950/40 rounded-xl border border-rose-200 dark:border-rose-900">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div>
            <label className="block font-bold text-neutral-700 dark:text-neutral-300 mb-1">{t('거래처명')} *</label>
            <input
              type="text"
              required
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder={t('거래처 이름 입력')}
              className="w-full px-3 py-2 border rounded-xl dark:bg-neutral-800 dark:border-neutral-700 font-medium"
            />
          </div>
          <div>
            <label className="block font-bold text-neutral-700 dark:text-neutral-300 mb-1">{t('사업자등록번호')}</label>
            <input
              type="text"
              value={bizNo}
              onChange={e => setBizNo(e.target.value)}
              placeholder="000-00-00000"
              className="w-full px-3 py-2 border rounded-xl dark:bg-neutral-800 dark:border-neutral-700 font-mono"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-neutral-700 dark:text-neutral-300 mb-1">{t('연락처')}</label>
              <input
                type="text"
                value={contact}
                onChange={e => setContact(e.target.value)}
                placeholder="010-0000-0000"
                className="w-full px-3 py-2 border rounded-xl dark:bg-neutral-800 dark:border-neutral-700 font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-neutral-700 dark:text-neutral-300 mb-1">{t('이메일')}</label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="info@company.com"
                className="w-full px-3 py-2 border rounded-xl dark:bg-neutral-800 dark:border-neutral-700"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-neutral-200 dark:border-neutral-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 font-bold"
            >
              {t('취소')}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold disabled:opacity-50"
            >
              {submitting ? t('저장 중...') : t('등록 완료')}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
