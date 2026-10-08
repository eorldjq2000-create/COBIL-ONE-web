import React, { useState } from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';

export interface ApiKeyCreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (input: { name: string; scopes: string[]; expires_in_days: 30 | 90 | 365 }) => Promise<void>;
}

export function ApiKeyCreateModal({ isOpen, onClose, onCreate }: ApiKeyCreateModalProps) {
  const { t } = useLanguage();
  const [name, setName] = useState('');
  const [scopes, setScopes] = useState<string[]>(['read:items']);
  const [expiresInDays, setExpiresInDays] = useState<30 | 90 | 365>(90);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const toggleScope = (scope: string) => {
    setScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setErrorMsg(t('키 이름을 입력하세요.'));
      return;
    }
    if (scopes.length === 0) {
      setErrorMsg(t('최소 1개 이상의 권한을 선택하세요.'));
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await onCreate({ name: trimmed, scopes, expires_in_days: expiresInDays });
      setName('');
      setScopes(['read:items']);
      setExpiresInDays(90);
      onClose();
    } catch {
      setErrorMsg(t('발급 가능한 최대 키 개수에 도달했습니다.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
        <div className="w-full max-w-lg rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 p-6 shadow-xl space-y-4">
          <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            {t('새 API 키 발급')}
          </h3>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                {t('키 이름')}
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={40}
                placeholder={t('키 이름을 입력하세요.')}
                className="w-full text-xs px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                {t('권한 범위')}
              </label>
              <div className="space-y-2 border border-zinc-200 dark:border-zinc-700 rounded-lg p-3 text-xs">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={scopes.includes('read:items')}
                    onChange={() => toggleScope('read:items')}
                  />
                  <span>{t('품목 조회')}</span>
                  <span className="text-zinc-400 font-mono text-[11px]">(read:items)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={scopes.includes('read:clients')}
                    onChange={() => toggleScope('read:clients')}
                  />
                  <span>{t('거래처 조회')}</span>
                  <span className="text-zinc-400 font-mono text-[11px]">(read:clients)</span>
                  <span className="ml-auto px-1.5 py-0.5 rounded text-[10px] bg-red-100 dark:bg-red-950/50 text-red-700 dark:text-red-300 font-medium">
                    {t('개인정보 포함')}
                  </span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={scopes.includes('read:sales-orders')}
                    onChange={() => toggleScope('read:sales-orders')}
                  />
                  <span>{t('주문서 조회')}</span>
                  <span className="text-zinc-400 font-mono text-[11px]">(read:sales-orders)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={scopes.includes('read:purchase-orders')}
                    onChange={() => toggleScope('read:purchase-orders')}
                  />
                  <span>{t('발주서 조회')}</span>
                  <span className="text-zinc-400 font-mono text-[11px]">(read:purchase-orders)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={scopes.includes('read:journal-entries')}
                    onChange={() => toggleScope('read:journal-entries')}
                  />
                  <span>{t('분개장 조회')}</span>
                  <span className="text-zinc-400 font-mono text-[11px]">(read:journal-entries)</span>
                </label>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                {t('만료 기간')}
              </label>
              <div className="flex gap-4 text-xs">
                {[
                  { value: 30 as const, label: t('30일') },
                  { value: 90 as const, label: t('90일') },
                  { value: 365 as const, label: t('365일 (1년)') },
                ].map((item) => (
                  <label key={item.value} className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="expires_in_days"
                      checked={expiresInDays === item.value}
                      onChange={() => setExpiresInDays(item.value)}
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {errorMsg && (
              <p className="text-xs text-red-600 dark:text-red-400">{errorMsg}</p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-600 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-700 transition"
              >
                {t('취소')}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 transition"
              >
                {submitting ? t('발급 중...') : t('발급하기')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}

export default ApiKeyCreateModal;
