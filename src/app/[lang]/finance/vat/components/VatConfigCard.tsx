"use client";

import React, { useState } from 'react';
import { Settings, Key, ShieldCheck, Save, Loader2 } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from 'sonner';
import { useApiClient } from '@/lib/apiClient';

export type VatProviderType = 'POPBILL_HOMETAX' | 'EXCEL_ONLY';

export function normalizeVatProvider(raw?: string | null): VatProviderType {
  if (raw === 'POPBILL' || raw === 'POPBILL_HOMETAX') return 'POPBILL_HOMETAX';
  return 'EXCEL_ONLY';
}

interface VatConfigCardProps {
  company_code?: string;
  configEnabled: boolean;
  setConfigEnabled: (val: boolean) => void;
  provider: VatProviderType | string;
  setProvider: (val: VatProviderType) => void;
  hasApiKey: boolean;
  setHasApiKey: (val: boolean) => void;
  apiSecret: string;
  setApiSecret: (val: string) => void;
  hasSecret: boolean;
  setHasSecret: (val: boolean) => void;
  setIsApiConnected: (val: boolean) => void;
}

export function VatConfigCard({
  company_code,
  configEnabled,
  setConfigEnabled,
  provider,
  setProvider,
  hasApiKey,
  setHasApiKey,
  apiSecret,
  setApiSecret,
  hasSecret,
  setHasSecret,
  setIsApiConnected,
}: VatConfigCardProps) {
  const { t } = useLanguage();
  const apiFetch = useApiClient();
  const [apiKey, setApiKey] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);

  const activeProvider = normalizeVatProvider(provider);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company_code) return;

    setSavingConfig(true);
    try {
      const payloadSecret = apiSecret === '••••••••' ? undefined : apiSecret;
      const trimmedKey = apiKey.trim();
      const res = await apiFetch('/api/finance/vat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'UPDATE_CONFIG',
          apiConfig: {
            enabled: configEnabled,
            provider: activeProvider,
            ...(trimmedKey ? { apiKey: trimmedKey } : {}),
            ...(payloadSecret ? { apiSecret: payloadSecret } : {}),
          },
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || t('설정 저장에 실패했습니다.'));
      }

      toast.success(t('VAT API 연동 설정이 안전하게 저장되었습니다.'));
      setIsApiConnected(configEnabled && activeProvider === 'POPBILL_HOMETAX');
      if (trimmedKey) {
        setHasApiKey(true);
        setApiKey('');
      }
      if (payloadSecret) {
        setHasSecret(true);
        setApiSecret('••••••••');
      }
    } catch {
      toast.error(t('설정 저장 중 오류가 발생했습니다.'));
    } finally {
      setSavingConfig(false);
    }
  };

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm space-y-4">
      <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-4">
        <div className="flex items-center gap-2">
          <Settings className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
          <h2 className="text-base font-bold text-neutral-900 dark:text-white">{t('부가세 자료 연동 설정')}</h2>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-neutral-500">{t('외부 연동 사용(팝빌 홈택스 자동 수집 또는 엑셀 업로드)')}</span>
          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={configEnabled}
              onChange={(e) => setConfigEnabled(e.target.checked)}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-neutral-200 peer-focus:outline-none rounded-full peer dark:bg-neutral-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-neutral-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:after:border-neutral-600 peer-checked:bg-indigo-600"></div>
          </label>
        </div>
      </div>

      <form onSubmit={handleSaveConfig} className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label htmlFor="vat-provider-select" className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
              {t('연동 서비스 제공사')}
            </label>
            <select
              id="vat-provider-select"
              value={activeProvider}
              onChange={(e) => setProvider(e.target.value as VatProviderType)}
              className="w-full text-sm px-3 py-2 border border-neutral-300 dark:border-neutral-700 rounded-xl bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            >
              <option value="POPBILL_HOMETAX">{t('팝빌 홈택스 수집')}</option>
              <option value="EXCEL_ONLY">{t('합계표 엑셀 업로드 전용')}</option>
            </select>
          </div>

          <div>
            <label htmlFor="vat-api-key-input" className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
              {t('API Key (클라이언트 키)')}
            </label>
            <div className="relative">
              <Key className="w-4 h-4 absolute left-3 top-2.5 text-neutral-400" />
              <input
                id="vat-api-key-input"
                type="text"
                placeholder={hasApiKey ? t('저장됨') : t('API Key 입력')}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                className="w-full text-sm pl-9 pr-3 py-2 border border-neutral-300 dark:border-neutral-700 rounded-xl bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="vat-api-secret-input" className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
              {t('API Secret (비밀키)')}
            </label>
            <div className="relative">
              <ShieldCheck className="w-4 h-4 absolute left-3 top-2.5 text-neutral-400" />
              <input
                id="vat-api-secret-input"
                type="password"
                placeholder={hasSecret ? '••••••••' : t('API Secret 입력')}
                value={apiSecret}
                onChange={(e) => setApiSecret(e.target.value)}
                onFocus={() => {
                  if (apiSecret === '••••••••') setApiSecret('');
                }}
                className="w-full text-sm pl-9 pr-3 py-2 border border-neutral-300 dark:border-neutral-700 rounded-xl bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={savingConfig}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-colors disabled:opacity-50"
          >
            {savingConfig ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            {t('API 연동 설정 저장')}
          </button>
        </div>
      </form>
    </div>
  );
}
