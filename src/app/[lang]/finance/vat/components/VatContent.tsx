'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useApiClient } from '@/lib/apiClient';
import SubscriptionGuard from '@/components/SubscriptionGuard';
import { AlertTriangle } from 'lucide-react';
import toast from 'react-hot-toast';
import { useLanguage } from "@/contexts/LanguageContext";
import { doc, getDoc, collection, query, orderBy, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { TaxInvoice } from '@/hooks/useTaxFinance';

import { VatStatusBanner } from '../components/VatStatusBanner';
import { VatConfigCard } from '../components/VatConfigCard';
import { VatFallbackSection } from '../components/VatFallbackSection';
import { VatInvoicesTable } from '../components/VatInvoicesTable';

export default function VatContent() {
  const { t } = useLanguage();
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

  const hasCustomPermission =
    appUser?.role === 'master' ||
    appUser?.role === 'admin' ||
    appUser?.custom_permissions?.canViewFinance !== false;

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
          <VatStatusBanner isApiConnected={isApiConnected} />
        </div>

        {/* VAT API 연동 설정 폼 */}
        <VatConfigCard
          company_code={appUser?.company_code ?? undefined}
          configEnabled={configEnabled}
          setConfigEnabled={setConfigEnabled}
          provider={provider}
          setProvider={setProvider}
          apiKey={apiKey}
          setApiKey={setApiKey}
          apiSecret={apiSecret}
          setApiSecret={setApiSecret}
          hasSecret={hasSecret}
          setHasSecret={setHasSecret}
          setIsApiConnected={setIsApiConnected}
        />

        {/* 연동 상태 또는 수동 폴백 뷰 */}
        <VatFallbackSection isApiConnected={isApiConnected} onFileUpload={handleFileUpload} />

        {/* 세금계산서 실데이터 구독 리스트 */}
        <VatInvoicesTable taxInvoices={taxInvoices} loading={loading} />
      </div>
    </SubscriptionGuard>
  );
}
