"use client";

import React, { useState, useRef } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useApiClient } from '@/lib/apiClient';
import ModalPortal from '@/components/common/ModalPortal';
import { X, FileText, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

export interface JournalLineInput {
  account_code: string;
  account_name?: string;
  debit: number;
  credit: number;
}

export interface EditDraftJournalModalProps {
  isOpen: boolean;
  entry: { id: string; date?: string; description?: string; memo?: string; lines?: JournalLineInput[]; version?: number } | null;
  onClose: () => void;
  onSaved: () => void;
}

export function resolveModalIdempotencyKey(currentKey: string | null, lastFingerprint: string | null, nextFingerprint: string) {
  if (!currentKey || lastFingerprint !== nextFingerprint) {
    return { key: crypto.randomUUID(), fingerprint: nextFingerprint };
  }
  return { key: currentKey, fingerprint: lastFingerprint };
}

export async function submitJournalUpdate({
  id, date, description, memo, lines, version, idempotencyKey, apiFetch, onSaved, onClose, onError, onSuccess,
}: {
  id: string; date: string; description: string; memo?: string; lines: JournalLineInput[];
  version?: number; idempotencyKey?: string;
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
  onSaved?: () => void; onClose?: () => void; onError?: (m: string) => void; onSuccess?: () => void;
}): Promise<boolean> {
  const sumDebit = lines.reduce((acc, l) => acc + (Number(l.debit) || 0), 0);
  const sumCredit = lines.reduce((acc, l) => acc + (Number(l.credit) || 0), 0);
  if (lines.length === 0 || sumDebit !== sumCredit || sumDebit <= 0) return false;

  const finalKey = idempotencyKey || crypto.randomUUID();
  const payload = {
    date, description, memo, ...(typeof version === 'number' ? { version } : {}),
    lines: lines.map(l => ({ account_code: l.account_code, account_name: l.account_name || undefined, debit: Number(l.debit) || 0, credit: Number(l.credit) || 0 })),
  };

  const res = await apiFetch('/api/finance/journal/update', {
    method: 'POST', body: JSON.stringify({ id, payload, idempotencyKey: finalKey }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 409 && data.code === 'IDEMPOTENCY_KEY_REUSED') {
      onError?.(data.error || '직전 요청이 처리됐을 수 있습니다. 목록을 확인하세요');
      return false;
    }
    onError?.(data.error || data.message || '전표 수정에 실패했습니다.');
    return false;
  }
  onSuccess?.(); onSaved?.(); onClose?.();
  return true;
}

export default function EditDraftJournalModal({ isOpen, entry, onClose, onSaved }: EditDraftJournalModalProps) {
  const { t } = useLanguage();
  const apiFetch = useApiClient();

  const [date, setDate] = useState(entry?.date || '');
  const [description, setDescription] = useState(entry?.description || '');
  const [memo, setMemo] = useState(entry?.memo || '');
  const [lines, setLines] = useState<JournalLineInput[]>(
    entry?.lines && entry.lines.length > 0
      ? entry.lines.map(l => ({ ...l, debit: Number(l.debit) || 0, credit: Number(l.credit) || 0 }))
      : [{ account_code: '101', account_name: '현금', debit: 0, credit: 0 }, { account_code: '401', account_name: '매출', debit: 0, credit: 0 }]
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const idempotencyKeyRef = useRef<string | null>(null);
  const lastFingerprintRef = useRef<string | null>(null);

  if (!isOpen || !entry) return null;

  const sumDebit = lines.reduce((acc, l) => acc + (Number(l.debit) || 0), 0);
  const sumCredit = lines.reduce((acc, l) => acc + (Number(l.credit) || 0), 0);
  const isBalanced = lines.length > 0 && sumDebit === sumCredit && sumDebit > 0;

  const handleLineChange = (index: number, field: keyof JournalLineInput, value: string | number) => {
    setLines(prev => { const next = [...prev]; next[index] = { ...next[index], [field]: value }; return next; });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isBalanced) return;
    setIsSubmitting(true);

    const canonicalPayload = {
      id: entry.id, date, description, memo, version: entry.version,
      lines: lines.map(l => ({ account_code: l.account_code, account_name: l.account_name || undefined, debit: Number(l.debit) || 0, credit: Number(l.credit) || 0 })),
    };
    const fingerprint = JSON.stringify(canonicalPayload);
    const resolved = resolveModalIdempotencyKey(idempotencyKeyRef.current, lastFingerprintRef.current, fingerprint);
    idempotencyKeyRef.current = resolved.key;
    lastFingerprintRef.current = resolved.fingerprint;

    try {
      await submitJournalUpdate({
        id: entry.id, date, description, memo, lines, version: entry.version,
        idempotencyKey: idempotencyKeyRef.current, apiFetch, onSaved, onClose,
        onError: msg => {
          toast.error(msg);
          if (msg.includes('직전 요청이 처리됐을 수 있습니다') || msg.includes('IDEMPOTENCY_KEY_REUSED')) {
            idempotencyKeyRef.current = crypto.randomUUID();
            lastFingerprintRef.current = null;
          }
        },
        onSuccess: () => {
          idempotencyKeyRef.current = null;
          lastFingerprintRef.current = null;
          toast.success(t('전표가 수정되었습니다.'));
        },
      });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : t('전표 수정에 실패했습니다.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-2xl p-6 space-y-4 shadow-2xl max-h-[90vh] flex flex-col">
          <div className="flex items-center justify-between pb-3 border-b border-neutral-200 dark:border-neutral-800">
            <div className="flex items-center gap-2">
              <FileText className="w-5 h-5 text-blue-500" />
              <h3 className="font-extrabold text-base text-neutral-900 dark:text-white">{t('임시전표 수정')}</h3>
            </div>
            <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500"><X className="w-5 h-5" /></button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 text-xs flex-1 overflow-y-auto pr-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-neutral-700 dark:text-neutral-300 mb-1">{t('일자')} *</label>
                <input type="date" required value={date} onChange={e => setDate(e.target.value)} className="w-full px-3 py-2 border rounded-xl dark:bg-neutral-800 dark:border-neutral-700 font-mono" />
              </div>
              <div>
                <label className="block font-bold text-neutral-700 dark:text-neutral-300 mb-1">{t('적요')} *</label>
                <input type="text" required value={description} onChange={e => setDescription(e.target.value)} placeholder={t('적요')} className="w-full px-3 py-2 border rounded-xl dark:bg-neutral-800 dark:border-neutral-700 font-medium" />
              </div>
            </div>

            <div>
              <label className="block font-bold text-neutral-700 dark:text-neutral-300 mb-1">{t('메모')}</label>
              <input type="text" value={memo} onChange={e => setMemo(e.target.value)} placeholder={t('메모')} className="w-full px-3 py-2 border rounded-xl dark:bg-neutral-800 dark:border-neutral-700" />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-neutral-700 dark:text-neutral-300">{t('전표 차변/대변 내역')}</span>
                <button type="button" onClick={() => setLines(prev => [...prev, { account_code: '', account_name: '', debit: 0, credit: 0 }])} className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:text-blue-700">
                  <Plus className="w-3.5 h-3.5" />{t('라인 추가')}
                </button>
              </div>

              <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
                <div className="overflow-x-auto"><table className="w-full text-left">
                  <thead className="bg-neutral-50 dark:bg-neutral-800/60 text-neutral-500 font-semibold border-b border-neutral-200 dark:border-neutral-800">
                    <tr><th className="px-3 py-2">{t('계정과목')}</th><th className="px-3 py-2 text-right">{t('차변')}</th><th className="px-3 py-2 text-right">{t('대변')}</th><th className="px-2 py-2 text-center w-8"></th></tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 font-mono">
                    {lines.map((line, idx) => (
                      <tr key={idx}>
                        <td className="p-2"><input type="text" value={line.account_code} onChange={e => handleLineChange(idx, 'account_code', e.target.value)} placeholder="101" className="w-full px-2 py-1 border rounded-lg dark:bg-neutral-800 dark:border-neutral-700" /></td>
                        <td className="p-2"><input type="number" min="0" value={line.debit || ''} onChange={e => handleLineChange(idx, 'debit', Number(e.target.value) || 0)} className="w-full px-2 py-1 text-right border rounded-lg dark:bg-neutral-800 dark:border-neutral-700 text-blue-600" /></td>
                        <td className="p-2"><input type="number" min="0" value={line.credit || ''} onChange={e => handleLineChange(idx, 'credit', Number(e.target.value) || 0)} className="w-full px-2 py-1 text-right border rounded-lg dark:bg-neutral-800 dark:border-neutral-700 text-red-600" /></td>
                        <td className="p-2 text-center">{lines.length > 1 && (<button type="button" onClick={() => setLines(prev => prev.filter((_, i) => i !== idx))} className="text-neutral-400 hover:text-rose-500"><Trash2 className="w-3.5 h-3.5" /></button>)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-neutral-50 dark:bg-neutral-800/40 font-mono font-bold border-t border-neutral-200 dark:border-neutral-800">
                    <tr><td className="px-3 py-2 text-neutral-500">{t('차변 합계')} / {t('대변 합계')}</td><td className="px-3 py-2 text-right text-blue-600">{new Intl.NumberFormat('ko-KR').format(sumDebit)}</td><td className="px-3 py-2 text-right text-red-600">{new Intl.NumberFormat('ko-KR').format(sumCredit)}</td><td></td></tr>
                  </tfoot>
                </table></div>
              </div>
              {!isBalanced && (<p className="text-[11px] font-bold text-rose-600 dark:text-rose-400">{t('차변과 대변 합계가 같아야 합니다.')}</p>)}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-neutral-200 dark:border-neutral-800">
              <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 font-bold">{t('취소')}</button>
              <button type="submit" disabled={!isBalanced || isSubmitting} className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold disabled:opacity-40 transition">{isSubmitting ? t('저장 중...') : t('저장')}</button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
