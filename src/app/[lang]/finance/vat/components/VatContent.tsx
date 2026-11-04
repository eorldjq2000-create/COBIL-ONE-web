'use client';

import { useState, useEffect, useMemo } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useApiClient } from '@/lib/apiClient';
import SubscriptionGuard from '@/components/SubscriptionGuard';
import { AlertTriangle, FileSpreadsheet } from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from "@/contexts/LanguageContext";
import { doc, getDoc, collection, query, orderBy } from 'firebase/firestore';
import { subscribeScoped } from '@/lib/branch/clientScope';
import { db } from '@/lib/firebase';
import { TaxInvoice } from '@/hooks/useTaxFinance';
import { hasPermission } from '@/utils/permissions';
import { getDefaultQuarterRange, buildVatLedger } from '@/components/finance/vat/vatLedgerRows';
import { exportVatLedgerExcel } from '@/components/finance/vat/exportVatLedgerExcel';
import { VatStatusBanner } from '../components/VatStatusBanner';
import { VatConfigCard, normalizeVatProvider, type VatProviderType } from '../components/VatConfigCard';
import { VatFallbackSection } from '../components/VatFallbackSection';
import { VatInvoicesTable } from '../components/VatInvoicesTable';
import { VatCollectTriggerCard } from '@/components/finance/vat/VatCollectTriggerCard';
import { VatSourceSummaryCard } from '@/components/finance/vat/VatSourceSummaryCard';

const inputCls = "px-2.5 py-1.5 text-xs bg-gray-50 dark:bg-neutral-800 border border-gray-300 dark:border-neutral-700 rounded-lg text-gray-700 dark:text-gray-200";
const exportBtnCls = "flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition disabled:opacity-50";

export default function VatContent() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  const [isApiConnected, setIsApiConnected] = useState<boolean | null>(null);
  const [taxInvoices, setTaxInvoices] = useState<TaxInvoice[]>([]);
  const [loading, setLoading] = useState(true);

  const defaultQuarter = useMemo(() => getDefaultQuarterRange(), []);
  const [from, setFrom] = useState(defaultQuarter.from);
  const [to, setTo] = useState(defaultQuarter.to);
  const [isExporting, setIsExporting] = useState(false);

  const [configEnabled, setConfigEnabled] = useState(false);
  const [provider, setProvider] = useState<VatProviderType>('POPBILL_HOMETAX');
  const [hasApiKey, setHasApiKey] = useState(false);
  const [apiSecret, setApiSecret] = useState('');
  const [hasSecret, setHasSecret] = useState(false);

  const numFmt = useMemo(() => new Intl.NumberFormat('ko-KR'), []);
  const ledger = useMemo(() => buildVatLedger(taxInvoices, { from, to }), [taxInvoices, from, to]);
  const quarter = useMemo(() => {
    const y = from.slice(0, 4) || '2026';
    const m = parseInt(from.slice(5, 7), 10) || 10;
    return `${y}Q${Math.ceil(m / 3)}`;
  }, [from]);

  useEffect(() => {
    async function initCheck() {
      if (!appUser?.company_code) { setIsApiConnected(false); return; }
      try {
        const res = await apiFetch(`/api/finance/vat?company_code=${appUser.company_code}`);
        if (res.ok) {
          const data = await res.json();
          if (data.success && data.apiConfig) {
            setConfigEnabled(data.apiConfig.enabled ?? false);
            setProvider(normalizeVatProvider(data.apiConfig.provider));
            setHasApiKey(Boolean(data.apiConfig.hasApiKey));
            setHasSecret(Boolean(data.apiConfig.hasApiSecret));
            setApiSecret(data.apiConfig.hasApiSecret ? '••••••••' : '');
            setIsApiConnected(data.apiConfig.enabled && normalizeVatProvider(data.apiConfig.provider) === 'POPBILL_HOMETAX');
          }
        }
        const snap = await getDoc(doc(db, 'Companies', appUser.company_code));
        const d = snap.data();
        if ((d?.apiKeys?.hometax || d?.hometax_api_key || d?.barobill_api_key) && isApiConnected === null) {
          setIsApiConnected(true);
        }
      } catch {
        setIsApiConnected(false);
      }
    }
    initCheck();
  }, [appUser?.company_code, apiFetch, isApiConnected]);

  useEffect(() => {
    if (!appUser?.company_code) { setTaxInvoices([]); setLoading(false); return; }
    const q = query(collection(db, 'Companies', appUser.company_code, 'TaxInvoices'), orderBy('created_at', 'desc'));
    return subscribeScoped(q, (s) => {
      setTaxInvoices(s.docs.map((d) => ({ id: d.id, ...d.data() } as TaxInvoice)));
      setLoading(false);
    }, () => setLoading(false));
  }, [appUser?.company_code]);

  const handleFileUpload = async (file: File, selectedProvider: string) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('provider', selectedProvider);
    formData.append('channelType', 'MANUAL_VAT');
    const res = await fetch('/api/finance/fallback', { method: 'POST', body: formData });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'VAT 세금계산서 엑셀 업로드 실패');
    toast.success(t('VAT 세금계산서 수동 업로드 완료 (WORM 감사 보존)'));
  };

  const handleExportExcel = async () => {
    setIsExporting(true);
    try {
      await exportVatLedgerExcel(ledger);
      toast.success(t('매입매출장 엑셀을 다운로드했습니다.'));
    } catch {
      toast.error(t('엑셀 다운로드 중 오류가 발생했습니다.'));
    } finally {
      setIsExporting(false);
    }
  };

  if (!hasPermission(appUser, 'canViewFinance')) {
    return (
      <div className="p-8 flex items-center justify-center min-h-[50vh]">
        <div className="bg-white dark:bg-neutral-900 p-8 rounded-xl shadow-sm text-center border border-neutral-200 dark:border-neutral-800">
          <AlertTriangle className="w-12 h-12 text-red-500 mx-auto mb-4" />
          <h2 className="text-xl font-bold text-gray-800 dark:text-white mb-2">{t('접근 권한이 없습니다')}</h2>
        </div>
      </div>
    );
  }

  const statCards = [
    { title: `${t('매출 합계')} (${ledger.sales.totals.count}${t('건')})`, amount: ledger.sales.totals.total_amount, sub: `${t('공급가')} ${numFmt.format(ledger.sales.totals.supply_amount)} / ${t('세액')} ${numFmt.format(ledger.sales.totals.tax_amount)}`, theme: 'bg-blue-50/60 dark:bg-blue-950/20 border-blue-200 dark:border-blue-900/40 text-blue-700 dark:text-blue-300' },
    { title: `${t('매입 합계')} (${ledger.purchases.totals.count}${t('건')})`, amount: ledger.purchases.totals.total_amount, sub: `${t('공급가')} ${numFmt.format(ledger.purchases.totals.supply_amount)} / ${t('세액')} ${numFmt.format(ledger.purchases.totals.tax_amount)}`, theme: 'bg-purple-50/60 dark:bg-purple-950/20 border-purple-200 dark:border-purple-900/40 text-purple-700 dark:text-purple-300' },
    { title: t('예상 차감 납부세액'), amount: ledger.overallTotals.netVatPayable, sub: `${t('매출세액')} - ${t('매입세액')}`, theme: 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/40 text-emerald-700 dark:text-emerald-300' },
  ];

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

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-gray-600 dark:text-neutral-300">{t('조회 기간')}</span>
              <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} />
              <span className="text-xs text-gray-400">~</span>
              <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} />
            </div>
            <button type="button" onClick={handleExportExcel} disabled={isExporting} className={exportBtnCls}>
              <FileSpreadsheet className="w-4 h-4" />
              <span>{isExporting ? t('생성 중...') : t('매입매출장 엑셀')}</span>
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {statCards.map((card, idx) => (
              <div key={idx} className={`p-3.5 border rounded-xl ${card.theme}`}>
                <span className="text-xs font-bold">{card.title}</span>
                <div className="text-base font-extrabold text-neutral-900 dark:text-neutral-100 mt-1">
                  {numFmt.format(card.amount)} {t('원')}
                </div>
                <div className="text-[11px] opacity-80 mt-0.5">{card.sub}</div>
              </div>
            ))}
          </div>
        </div>

        <VatCollectTriggerCard quarter={quarter} isApiConnected={isApiConnected} />
        <VatSourceSummaryCard quarter={quarter} />

        <VatConfigCard company_code={appUser?.company_code ?? undefined}
          configEnabled={configEnabled} setConfigEnabled={setConfigEnabled}
          provider={provider} setProvider={setProvider}
          hasApiKey={hasApiKey} setHasApiKey={setHasApiKey}
          apiSecret={apiSecret} setApiSecret={setApiSecret}
          hasSecret={hasSecret} setHasSecret={setHasSecret}
          setIsApiConnected={setIsApiConnected} />

        <VatFallbackSection isApiConnected={isApiConnected} onFileUpload={handleFileUpload} />
        <VatInvoicesTable taxInvoices={taxInvoices} loading={loading} />
      </div>
    </SubscriptionGuard>
  );
}
