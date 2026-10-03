"use client";

import React, { useState, useEffect } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { X, Building2 } from 'lucide-react';
import ModalPortal from '@/components/common/ModalPortal';
import { toast } from 'sonner';
import type { CounterpartyData } from '@/services/finance/counterparties';

export interface EditCounterpartyModalProps {
  isOpen: boolean;
  counterparty?: CounterpartyData | null;
  counterparties?: CounterpartyData[];
  onClose: () => void;
  onSuccess?: () => void;
}

export async function submitCounterpartyUpdate({
  id, input, fetchFn = fetch, onSuccess, onClose, onError,
}: {
  id: string;
  input: { client_name: string; business_number?: string; contact?: string; email?: string };
  fetchFn?: typeof fetch;
  onSuccess?: () => void;
  onClose?: () => void;
  onError?: (msg: string) => void;
}): Promise<boolean> {
  if (!id) {
    onError?.('거래처를 선택하세요');
    return false;
  }
  if (!input.client_name.trim()) {
    onError?.('거래처명을 입력해주세요.');
    return false;
  }
  const res = await fetchFn(`/api/finance/counterparties/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    onError?.(data.error || '거래처 수정 실패');
    return false;
  }
  onSuccess?.();
  onClose?.();
  return true;
}

export function EditCounterpartyModal({
  isOpen, counterparty, counterparties = [], onClose, onSuccess,
}: EditCounterpartyModalProps) {
  const { t } = useLanguage();
  const [selectedId, setSelectedId] = useState<string>(counterparty?.id || (counterparties[0]?.id || ''));
  const [name, setName] = useState(counterparty?.client_name || '');
  const [bizNo, setBizNo] = useState(counterparty?.business_number || counterparty?.biz_no || '');
  const [contact, setContact] = useState(counterparty?.contact || '');
  const [email, setEmail] = useState(counterparty?.email || '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (counterparty) {
      setSelectedId(counterparty.id);
      setName(counterparty.client_name || '');
      setBizNo(counterparty.business_number || counterparty.biz_no || '');
      setContact(counterparty.contact || '');
      setEmail(counterparty.email || '');
    } else if (counterparties.length > 0) {
      const first = counterparties.find(c => c.id === selectedId) || counterparties[0];
      setSelectedId(first.id);
      setName(first.client_name || '');
      setBizNo(first.business_number || first.biz_no || '');
      setContact(first.contact || '');
      setEmail(first.email || '');
    }
  }, [counterparty, counterparties, isOpen, selectedId]);

  if (!isOpen) return null;

  const handleSelectChange = (id: string) => {
    setSelectedId(id);
    const target = counterparties.find(c => c.id === id);
    if (target) {
      setName(target.client_name || '');
      setBizNo(target.business_number || target.biz_no || '');
      setContact(target.contact || '');
      setEmail(target.email || '');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = counterparty?.id || selectedId;
    setSubmitting(true);
    setError(null);
    try {
      await submitCounterpartyUpdate({
        id: targetId,
        input: {
          client_name: name.trim(),
          business_number: bizNo.trim() || undefined,
          contact: contact.trim() || undefined,
          email: email.trim() || undefined,
        },
        onSuccess: () => { toast.success(t('거래처가 수정되었습니다.')); onSuccess?.(); },
        onClose,
        onError: msg => { setError(msg); toast.error(msg); },
      });
    } catch (caught: unknown) {
      const msg = caught instanceof Error ? caught.message : t('거래처 수정 실패');
      setError(msg);
      toast.error(msg);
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
              <h3 className="font-extrabold text-base text-neutral-900 dark:text-white">{t('거래처 수정')}</h3>
            </div>
            <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500"><X className="w-5 h-5" /></button>
          </div>

          {error && <div className="p-3 text-xs font-bold text-rose-600 bg-rose-50 dark:bg-rose-950/40 rounded-xl border border-rose-200 dark:border-rose-900">{error}</div>}

          <form onSubmit={handleSubmit} className="space-y-3 text-xs">
            {!counterparty && counterparties.length > 0 && (
              <div>
                <label className="block font-bold text-neutral-700 dark:text-neutral-300 mb-1">{t('거래처 선택')}</label>
                <select value={selectedId} onChange={e => handleSelectChange(e.target.value)} className="w-full px-3 py-2 border rounded-xl dark:bg-neutral-800 dark:border-neutral-700 font-medium">
                  {counterparties.map(c => <option key={c.id} value={c.id}>{c.client_name}</option>)}
                </select>
              </div>
            )}
            <div>
              <label className="block font-bold text-neutral-700 dark:text-neutral-300 mb-1">{t('거래처명')} *</label>
              <input type="text" required value={name} onChange={e => setName(e.target.value)} placeholder={t('거래처 이름 입력')} className="w-full px-3 py-2 border rounded-xl dark:bg-neutral-800 dark:border-neutral-700 font-medium" />
            </div>
            <div>
              <label className="block font-bold text-neutral-700 dark:text-neutral-300 mb-1">{t('사업자등록번호')}</label>
              <input type="text" value={bizNo} onChange={e => setBizNo(e.target.value)} placeholder="000-00-00000" className="w-full px-3 py-2 border rounded-xl dark:bg-neutral-800 dark:border-neutral-700 font-mono" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-neutral-700 dark:text-neutral-300 mb-1">{t('연락처')}</label>
                <input type="text" value={contact} onChange={e => setContact(e.target.value)} placeholder="010-0000-0000" className="w-full px-3 py-2 border rounded-xl dark:bg-neutral-800 dark:border-neutral-700 font-mono" />
              </div>
              <div>
                <label className="block font-bold text-neutral-700 dark:text-neutral-300 mb-1">{t('이메일')}</label>
                <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="info@company.com" className="w-full px-3 py-2 border rounded-xl dark:bg-neutral-800 dark:border-neutral-700" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-neutral-200 dark:border-neutral-800">
              <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 font-bold">{t('취소')}</button>
              <button type="submit" disabled={submitting} className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold disabled:opacity-50">{submitting ? t('저장 중...') : t('저장')}</button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
