'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useApiClient } from '@/lib/apiClient';
import SubscriptionGuard from '@/components/SubscriptionGuard';
import { AlertTriangle, CheckCircle2, AlertCircle, Settings, Key, ShieldCheck, Save, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { useLanguage } from "@/contexts/LanguageContext";
import { ApiFallbackView } from '@/components/common/ApiFallbackView';
import { doc, getDoc, collection, query, orderBy, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { TaxInvoice } from '@/hooks/useTaxFinance';

export default function VATManagementPage() {
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  const [isApiConnected, setIsApiConnected] = useState<boolean | null>(null);
  const [taxInvoices, setTaxInvoices] = useState<TaxInvoice[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // VAT API Config State
  const [configEnabled, setConfigEnabled] = useState<boolean>(false);
  const [provider, setProvider] = useState<'POPBILL' | 'HOMETAX_DIRECT' | 'CARD_SCRAPING'>('POPBILL');
  const [apiKey, setApiKey] = useState<string>('');
  const [apiSecret, setApiSecret] = useState<string>('');
  const [hasSecret, setHasSecret] = useState<boolean>(false);
  const [savingConfig, setSavingConfig] = useState<boolean>(false);

  const fetchVatConfig = async (company_code: string) => {
    try {
      const res = await apiFetch(`/api/finance/vat?company_code=${company_code}`);
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.apiConfig) {
          setConfigEnabled(data.apiConfig.enabled ?? false);
          setProvider(data.apiConfig.provider || 'POPBILL');
          setApiKey(data.apiConfig.apiKey || '');
          if (data.apiConfig.hasApiSecret) {
            setHasSecret(true);
            setApiSecret('••••••••');
          } else {
            setHasSecret(false);
            setApiSecret('');
          }
          setIsApiConnected(data.apiConfig.enabled);
        }
      }
    } catch (err) {
      console.error('Failed to load VAT API config:', err);
    }
  };

  useEffect(() => {
    async function checkApiKey() {
      if (!appUser?.company_code) {
        setIsApiConnected(false);
        return;
      }
      try {
        await fetchVatConfig(appUser.company_code);

        // Fallback check on company doc if API config doc is not enabled
        const docRef = doc(db, 'Companies', appUser.company_code);
        const snap = await getDoc(docRef);
        const data = snap.data();
        const hometaxKey = data?.apiKeys?.hometax || data?.hometax_api_key || data?.barobill_api_key;
        if (hometaxKey && isApiConnected === null) {
          setIsApiConnected(true);
        }
      } catch (err) {
        console.error('Failed to check VAT/Hometax API key:', err);
        setIsApiConnected(false);
      }
    }
    checkApiKey();
  }, [appUser?.company_code]);

  useEffect(() => {
    if (!appUser?.company_code) {
      setTaxInvoices([]);
      setLoading(false);
      return;
    }

    const q = query(
      collection(db, 'Companies', appUser.company_code, 'TaxInvoices'),
      orderBy('created_at', 'desc')
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const docs = snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as TaxInvoice));
        setTaxInvoices(docs);
        setLoading(false);
      },
      (err) => {
        console.error('TaxInvoices sync error:', err);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [appUser?.company_code]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appUser?.company_code) return;

    setSavingConfig(true);
    try {
      const payloadSecret = apiSecret === '••••••••' ? undefined : apiSecret;
      const res = await apiFetch('/api/finance/vat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'UPDATE_CONFIG',
          apiConfig: {
            enabled: configEnabled,
            provider,
            apiKey,
            ...(payloadSecret ? { apiSecret: payloadSecret } : {}),
          },
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || '설정 저장에 실패했습니다.');
      }

      toast.success(t('VAT API 연동 설정이 안전하게 저장되었습니다.'));
      setIsApiConnected(configEnabled);
      if (payloadSecret) {
        setHasSecret(true);
        setApiSecret('••••••••');
      }
    } catch (err: any) {
      toast.error(err.message || t('설정 저장 중 오류가 발생했습니다.'));
    } finally {
      setSavingConfig(false);
    }
  };

  const handleFileUpload = async (file: File, selectedProvider: string) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('provider', selectedProvider);
    formData.append('channelType', 'MANUAL_VAT');

    const res = await fetch('/api/finance/fallback', {
      method: 'POST',
      body: formData,
    });

    const result = await res.json();
    if (!res.ok) {
      throw new Error(result.error || 'VAT 세금계산서 엑셀 업로드 실패');
    }
    toast.success(t(`${selectedProvider} VAT 세금계산서 수동 업로드 완료 (WORM 감사 보존)`));
  };

  const hasCustomPermission = appUser?.role === 'master' || appUser?.role === 'admin' || appUser?.custom_permissions?.canViewFinance !== false;

  if (!hasCustomPermission) {
    return (
      <div className="p-8 flex items-center justify-center h-full min-h-[50vh]">
        <div className="bg-white dark:bg-neutral-900 p-8 rounded-xl shadow-sm text-center border border-neutral-200 dark:border-neutral-800">
          <AlertTriangle className="w-12 h-12 text-red-500 mx-auto mb-4" />
          <h2 className="text-xl font-bold text-gray-800 dark:text-white mb-2">{t('접근 권한이 없습니다')}</h2>
        </div>
      </div>
    );
  }

  return (
    <SubscriptionGuard moduleId="finance">
      <div className="p-6 lg:p-8 max-w-4xl mx-auto space-y-6">
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">{t('고정자산 및 부가세 관리')}</h1>
            <p className="text-gray-500 mt-1">{t('세금계산서 대사 및 홈택스 스크래핑 내역 관리')}</p>
          </div>
          
          {isApiConnected !== null && (
            isApiConnected ? (
              <div className="flex items-center gap-2 px-3 py-1.5 bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 rounded-full text-sm font-semibold">
                <CheckCircle2 className="w-4 h-4" />
                {t('홈택스/바로빌 API 연동 중')}
              </div>
            ) : (
              <div className="flex items-center gap-2 px-3 py-1.5 bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400 rounded-full text-sm font-semibold shadow-sm" title={t('수동 조회 및 폴백 모드 활성화됨')}>
                <AlertTriangle className="w-4 h-4" />
                {t('수동 조회 및 폴백 모드 활성화됨')}
              </div>
            )
          )}
        </div>

        {/* VAT API 연동 설정 폼 */}
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-4">
            <div className="flex items-center gap-2">
              <Settings className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-base font-bold text-neutral-900 dark:text-white">{t('VAT API 연동 설정')}</h2>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-neutral-500">{t('자동 스크래핑 연동')}</span>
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
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  {t('연동 서비스 제공사')}
                </label>
                <select
                  value={provider}
                  onChange={(e) => setProvider(e.target.value as any)}
                  className="w-full text-sm px-3 py-2 border border-neutral-300 dark:border-neutral-700 rounded-xl bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                >
                  <option value="POPBILL">{t('팝빌 (POPBILL)')}</option>
                  <option value="HOMETAX_DIRECT">{t('국세청 홈택스 직접 연동')}</option>
                  <option value="CARD_SCRAPING">{t('여신금융협회/카드 스크래핑')}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  {t('API Key (클라이언트 키)')}
                </label>
                <div className="relative">
                  <Key className="w-4 h-4 absolute left-3 top-2.5 text-neutral-400" />
                  <input
                    type="text"
                    placeholder={t('API Key 입력')}
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    className="w-full text-sm pl-9 pr-3 py-2 border border-neutral-300 dark:border-neutral-700 rounded-xl bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  {t('API Secret (비밀키)')}
                </label>
                <div className="relative">
                  <ShieldCheck className="w-4 h-4 absolute left-3 top-2.5 text-neutral-400" />
                  <input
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

        {isApiConnected === null ? (
          <div className="h-40 flex items-center justify-center">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
          </div>
        ) : isApiConnected ? (
          <div className="bg-white dark:bg-neutral-800 rounded-2xl p-8 shadow-sm border border-gray-100 dark:border-neutral-700/50">
            <div className="text-center py-12">
              <CheckCircle2 className="w-16 h-16 text-green-500 mx-auto mb-4" />
              <h2 className="text-xl font-bold text-gray-900 dark:text-white">{t('홈택스/바로빌 스크래핑 파이프라인 가동 중')}</h2>
              <p className="text-gray-500 mt-2">{t('매일 새벽 4~6시 사이 백그라운드 스케줄러를 통해 국세청 데이터가 자동 수합됩니다.')}</p>
            </div>
          </div>
        ) : (
          <div className="flex justify-center pt-2">
            <ApiFallbackView
              title={t('국세청/홈택스 API 미등록 — VAT 세금계산서 수동 폴백 모드')}
              description={t('홈택스 인증서 또는 API 키가 등록되지 않았습니다. 국세청 홈택스에서 매입/매출 세금계산서 합계표(Excel/CSV)를 다운로드하여 아래에 수동으로 업로드하십시오.')}
              channelType="MANUAL_VAT"
              dropdownOptions={[
                { label: '국세청 홈택스 (매입 세금계산서)', portalUrl: 'https://www.hometax.go.kr' },
                { label: '국세청 홈택스 (매출 세금계산서)', portalUrl: 'https://www.hometax.go.kr' },
                { label: '위수탁 세금계산서 포털', portalUrl: 'https://www.hometax.go.kr' },
              ]}
              onFileUpload={handleFileUpload}
            />
          </div>
        )}

        {/* 세금계산서 실데이터 구독 리스트 */}
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm space-y-4">
          <h2 className="text-base font-bold text-neutral-900 dark:text-white">{t('세금계산서 대장 목록')} ({taxInvoices.length})</h2>
          {loading ? (
            <div className="h-16 bg-neutral-100 dark:bg-neutral-800 rounded-xl animate-pulse" />
          ) : taxInvoices.length === 0 ? (
            <div className="p-8 text-center bg-neutral-50 dark:bg-neutral-950 rounded-2xl border border-dashed border-neutral-300 dark:border-neutral-800 space-y-3">
              <AlertCircle className="w-10 h-10 text-neutral-400 mx-auto" />
              <p className="text-sm font-bold text-neutral-700 dark:text-neutral-300">{t('등록된 세금계산서 내역이 없습니다.')}</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-400 font-extrabold uppercase">
                    <th className="py-2.5 px-3">{t('발행/등록일')}</th>
                    <th className="py-2.5 px-3">{t('승인번호')}</th>
                    <th className="py-2.5 px-3">{t('구분')}</th>
                    <th className="py-2.5 px-3">{t('거래처명')}</th>
                    <th className="py-2.5 px-3 text-right">{t('공급가액')}</th>
                    <th className="py-2.5 px-3 text-right">{t('세액(10%)')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 font-mono">
                  {taxInvoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                      <td className="py-3 px-3 text-neutral-500">{inv.date || '-'}</td>
                      <td className="py-3 px-3 font-bold text-neutral-900 dark:text-white">{inv.app_no || inv.id}</td>
                      <td className="py-3 px-3">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-black ${inv.type === '매출' ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'}`}>
                          {inv.type || '매입'}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-bold">{inv.client}</td>
                      <td className="py-3 px-3 text-right">{formatCurrency(inv.supply_amount || 0)}</td>
                      <td className="py-3 px-3 text-right font-bold text-blue-600">{formatCurrency(inv.tax_amount || 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </SubscriptionGuard>
  );
}


