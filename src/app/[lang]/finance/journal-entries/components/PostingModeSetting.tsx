'use client';

import React, { useEffect, useState, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { v2AuthFetch } from '@/lib/v2/authFetch';
import { X, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import type { PostingMode } from '@/lib/finance/postingMode';
import ModalPortal from '@/components/common/ModalPortal';

interface PostingModeSettingProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved?: (mode: PostingMode) => void;
}

export function PostingModeSetting({ isOpen, onClose, onSaved }: PostingModeSettingProps) {
  const { appUser } = useAuth();
  const { t } = useLanguage();
  const tRef = useRef(t);
  tRef.current = t;
  const companyRef = useRef(appUser?.company_code || '');
  companyRef.current = appUser?.company_code || '';
  const idemRef = useRef<{ mode: PostingMode; key: string } | null>(null);
  const [mode, setMode] = useState<PostingMode>('IMPORTANT_ONLY');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setMessage(null);
      return;
    }
    let isMounted = true;
    setLoading(true);
    const headers: Record<string, string> = {};
    if (companyRef.current) headers['x-company-id'] = companyRef.current;
    v2AuthFetch('/api/v2/finance/posting-mode', { headers })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Failed'))))
      .then((data) => {
        if (isMounted && data.mode) {
          setMode(data.mode);
        }
      })
      .catch(() => {
        if (isMounted) {
          setMessage({ type: 'error', text: tRef.current('저장 중 오류가 발생했습니다.') });
        }
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => { isMounted = false; };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSave = async () => {
    setSaving(true);
    setMessage(null);
    try {
      if (!idemRef.current || idemRef.current.mode !== mode) {
        idemRef.current = { mode, key: crypto.randomUUID() };
      }
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'Idempotency-Key': idemRef.current.key,
      };
      if (companyRef.current) headers['x-company-id'] = companyRef.current;
      const res = await v2AuthFetch('/api/v2/finance/posting-mode', {
        method: 'PUT',
        headers,
        body: JSON.stringify({ mode }),
      });
      if (!res.ok) throw new Error('Save failed');
      idemRef.current = null;
      const data = await res.json();
      setMessage({ type: 'success', text: t('전표 반영 방식이 저장되었습니다.') });
      if (onSaved) onSaved(data.mode);
      setTimeout(() => onClose(), 800);
    } catch {
      setMessage({ type: 'error', text: t('저장 중 오류가 발생했습니다.') });
    } finally {
      setSaving(false);
    }
  };

  const options: Array<{ value: PostingMode; title: string; desc: string }> = [
    { value: 'IMMEDIATE', title: t('즉시 반영'), desc: t('수기 입력 및 자동 생성 전표 모두 승인 대기 없이 즉시 반영됩니다.') },
    { value: 'IMPORTANT_ONLY', title: t('중요 전표만 확인 (기본)'), desc: t('자동 생성 전표(감가상각·대손·퇴직·급여·외환 등)는 승인 대기(DRAFT), 수기 전표는 즉시 반영됩니다.') },
    { value: 'ALL', title: t('모든 전표 확인'), desc: t('수기 및 자동 생성 전표 모두 승인 대기(DRAFT)로 등록되어 관리자 확인을 거칩니다.') },
  ];

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
        <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-2xl dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
          <div className="flex items-center justify-between border-b border-neutral-100 pb-4 dark:border-neutral-800">
            <h2 className="text-lg font-bold text-neutral-900 dark:text-white">{t('전표 반영 방식')}</h2>
            <button onClick={onClose} className="rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-600 dark:hover:bg-neutral-800 dark:hover:text-neutral-300">
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mt-4 space-y-3">
            {loading ? (
              <div className="flex items-center justify-center py-8 text-neutral-500">
                <Loader2 className="h-5 w-5 animate-spin mr-2" />
                <span>{t('설정 불러오는 중...')}</span>
              </div>
            ) : (
              options.map((opt) => (
                <label
                  key={opt.value}
                  className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 transition-colors ${
                    mode === opt.value
                      ? 'border-indigo-600 bg-indigo-50/40 dark:border-indigo-500 dark:bg-indigo-950/20'
                      : 'border-neutral-200 hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-800/50'
                  }`}
                >
                  <input
                    type="radio" name="postingMode" value={opt.value}
                    checked={mode === opt.value} onChange={() => setMode(opt.value)}
                    className="mt-1 h-4 w-4 text-indigo-600 focus:ring-indigo-500"
                  />
                  <div className="flex-1">
                    <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{opt.title}</div>
                    <div className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">{opt.desc}</div>
                  </div>
                </label>
              ))
            )}
          </div>

          {message && (
            <div className={`mt-4 flex items-center gap-2 rounded-lg p-3 text-xs font-medium ${
              message.type === 'success'
                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400'
                : 'bg-rose-50 text-rose-700 dark:bg-rose-950/30 dark:text-rose-400'
            }`}>
              {message.type === 'success' ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
              <span>{message.text}</span>
            </div>
          )}

          <div className="mt-6 flex justify-end gap-2 border-t border-neutral-100 pt-4 dark:border-neutral-800">
            <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800">
              {t('닫기')}
            </button>
            <button type="button" disabled={loading || saving} onClick={handleSave} className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {t('저장')}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
