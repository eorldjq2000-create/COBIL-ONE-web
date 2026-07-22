"use client";

import React, { useState, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { db, auth } from "@/lib/firebase";
import { doc, getDoc, collection, addDoc, serverTimestamp } from "firebase/firestore";
import { toast } from "sonner";
import { 
  Building2, Calculator, CreditCard, Landmark, Sun, Cloud, CloudRain, 
  CloudLightning, AlertTriangle, HelpCircle, FileCheck, CheckCircle2, 
  ArrowLeft, Search, Plus, Calendar, RefreshCw, Layers, Send, Check
} from "lucide-react";
import Link from "next/link";
import { fetchRealTimeWeather, WeatherData } from "@/lib/weather";
import { classifyMerchant, CardTransaction } from "@/lib/cardClassifier";
import { useLanguage } from "@/contexts/LanguageContext";

export default function TaxFinancePage() {
    const { t } = useLanguage();
  const { appUser } = useAuth();
  const [apiSettings, setApiSettings] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<string>("");

  // Weather States
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);

  // Tax Invoice States
  const [taxInvoices, setTaxInvoices] = useState<any[]>([
    { id: "TX-9901", date: "2026-07-10", type: "매출", client: "(주)대한상사", supply_amount: 1500000, tax_amount: 150000, status: "SUCCESS", app_no: "20260710-41000010-0012" },
    { id: "TX-9902", date: "2026-07-11", type: "매입", client: "한결세무법인", supply_amount: 500000, tax_amount: 50000, status: "SUCCESS", app_no: "20260711-41000011-0492" }
  ]);
  const [invoiceForm, setInvoiceForm] = useState({ type: "매출", client: "", amount: "", email: "" });
  const [invoiceSubmitting, setInvoiceSubmitting] = useState(false);

  // Card Transaction States
  const [cardTxList, setCardTxList] = useState<CardTransaction[]>([]);
  const [cardLoading, setCardLoading] = useState(false);
  const [selectedTxIds, setSelectedTxIds] = useState<Record<string, boolean>>({});
  const [sentTxIds, setSentTxIds] = useState<Record<string, boolean>>({});
  const [txSearch, setTxSearch] = useState("");

  // Bank Account States
  const [bankAccounts, setBankAccounts] = useState<any[]>([
    { bank: "신한은행", account_no: "100-302-999201", type: "법인보통예금", balance: 42150000, updated: "방금 전" },
    { bank: "KB국민은행", account_no: "400201-01-382902", type: "주거래보통예금", balance: 125800000, updated: "방금 전" },
    { bank: "우리은행", account_no: "1002-882-192011", type: "부가가치세납부계좌", balance: 5900000, updated: "방금 전" }
  ]);
  const [bankHistory, setBankHistory] = useState<any[]>([
    { date: "2026-07-12 14:22", bank: "신한은행", desc: "주식회사 빌드업", amount: 1500000, type: "입금" },
    { date: "2026-07-12 11:05", bank: "KB국민은행", desc: "김민수(급여)", amount: -3200000, type: "출금" },
    { date: "2026-07-11 17:50", bank: "우리은행", desc: "부가세 분기납부", amount: -450000, type: "출금" }
  ]);

  // Tax Report States
  const [vatReport, setVatReport] = useState({ sales: 12500000, purchase: 4200000, estimatedVat: 830000 });

  const hasPermission = appUser?.role === 'master' || appUser?.role === 'admin' || appUser?.custom_permissions?.canViewFinance !== false;

  // 1. Fetch API settings & determine tabs
  useEffect(() => {
    const fetchApis = async () => {
      try {
        const snap = await getDoc(doc(db, "system_config", "global_apis"));
        if (snap.exists()) {
          const globalData = snap.data();
          const transformed = {
            weather_api: {
              enabled: globalData.weather_enabled ?? false,
              api_key: globalData.weather_key ?? ""
            },
            tax_invoice_api: {
              enabled: globalData.tax_invoice_enabled ?? false,
              popbill_id: globalData.popbill_id ?? "",
              popbill_auth_key: globalData.popbill_auth_key ?? ""
            },
            card_api: {
              enabled: globalData.card_enabled ?? false,
              codef_client_id: globalData.codef_card_client_id ?? "",
              codef_client_secret: globalData.codef_card_client_secret ?? ""
            },
            bank_api: {
              enabled: globalData.bank_enabled ?? false,
              codef_client_id: globalData.codef_bank_client_id ?? "",
              codef_bank_client_secret: globalData.codef_bank_client_secret ?? ""
            }
          };
          setApiSettings(transformed);
          
          // Select default active tab based on what's enabled
          if (transformed.weather_api?.enabled) setActiveTab("weather");
          else if (transformed.tax_invoice_api?.enabled) setActiveTab("invoice");
          else if (transformed.card_api?.enabled) setActiveTab("card");
          else if (transformed.bank_api?.enabled) setActiveTab("bank");
        }
      } catch (err) {
        console.error("Failed to load APIs settings", err);
      } finally {
        setLoading(false);
      }
    };
    fetchApis();
  }, [appUser]);

  // 2. Fetch live weather when tab changes
  useEffect(() => {
    if (activeTab === "weather" && apiSettings?.weather_api?.enabled) {
      loadWeather();
    }
  }, [activeTab, apiSettings]);

  const loadWeather = () => {
    setWeatherLoading(true);
    // Geolocation API로 현재 위치 기반 날씨 조회 (사용자 요청 반영)
    if (!navigator.geolocation) {
      toast.error("이 브라우저는 위치 정보를 지원하지 않습니다.")
      setWeatherLoading(false)
      return
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude
        const lon = pos.coords.longitude
        try {
          const data = await fetchRealTimeWeather(lat, lon, apiSettings?.weather_api?.api_key)
          setWeather(data)
        } catch {
          toast.error("날씨 정보 조회 실패")
        } finally {
          setWeatherLoading(false)
        }
      },
      (err) => {
        // 위치 거부 시 서울 기본값 fallback
        console.warn("위치 정보 거부, 서울 기본값 사용:", err.message)
        fetchRealTimeWeather(37.5665, 126.9780, apiSettings?.weather_api?.api_key)
          .then(d => setWeather(d))
          .catch(() => toast.error("날씨 정보 조회 실패"))
          .finally(() => setWeatherLoading(false))
      },
      { timeout: 8000 }
    )
  }

  const hasAnyEnabledApi = apiSettings && (
    apiSettings.weather_api?.enabled || 
    apiSettings.tax_invoice_api?.enabled || 
    apiSettings.card_api?.enabled || 
    apiSettings.bank_api?.enabled
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  // Permission Guard
  if (!hasPermission) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center p-4">
        <AlertTriangle className="w-12 h-12 text-red-500 mb-4" />
        <h2 className="text-xl font-bold mb-2">{t('접근 권한이 없습니다.')}</h2>
        <p className="text-neutral-500 mb-6">{t('회계 및 자금 관리에 접근할 수 있는 권한이 부여되지 않았습니다.')}</p>
        <Link href="/dashboard" className="px-5 py-2.5 bg-blue-600 text-white rounded-xl font-medium">{t('대시보드로 이동')}</Link>
      </div>
    );
  }

  // Feature Toggle Guard - API 미등록 시 데모 모드 배너 표시 (탭 차단 해제)
  const isDemoMode = !hasAnyEnabledApi

  // 3. Tax Invoice Submission (Popbill Simulation)
  const handleIssueInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoiceForm.client || !invoiceForm.amount) {
      toast.error("가맹점(거래처) 및 금액을 바르게 기입해 주세요.");
      return;
    }
    setInvoiceSubmitting(true);
    
    // Simulate Popbill sandbox issuing delay
    setTimeout(() => {
      const supplyAmt = Math.round(Number(invoiceForm.amount) / 1.1);
      const taxAmt = Number(invoiceForm.amount) - supplyAmt;
      const serial = new Date().toISOString().replace(/[-T:]/g, "").slice(0, 14);
      
      const newInvoice = {
        id: `TX-${serial.slice(8, 12)}`,
        date: new Date().toISOString().split('T')[0],
        type: invoiceForm.type,
        client: invoiceForm.client,
        supply_amount: supplyAmt,
        tax_amount: taxAmt,
        status: "SUCCESS",
        app_no: `${serial.slice(0,8)}-popbill-sandbox-${serial.slice(8,12)}`
      };
      
      setTaxInvoices(prev => [newInvoice, ...prev]);
      setInvoiceForm({ type: "매출", client: "", amount: "", email: "" });
      setInvoiceSubmitting(false);
      toast.success(`${invoiceForm.type} 세금계산서가 성공적으로 국세청 전송 모의 발행 완료되었습니다.`);
    }, 1500);
  };

  // 4. Fetch Card Transaction simulation
  const fetchCardTransactions = () => {
    setCardLoading(true);
    // Mock Codef API scraping result
    setTimeout(() => {
      const mockList: CardTransaction[] = [
        { id: "card-1", card_no: "9401-****-****-0492", approved_at: "2026-07-12 12:44:50", merchant_name: "김밥천국 강남점", amount: 15000 },
        { id: "card-2", card_no: "9401-****-****-0492", approved_at: "2026-07-12 18:20:11", merchant_name: "스타벅스 무교점", amount: 6200 },
        { id: "card-3", card_no: "9401-****-****-0492", approved_at: "2026-07-11 11:05:00", merchant_name: "카카오T 택시호출", amount: 9800 },
        { id: "card-4", card_no: "5202-****-****-8810", approved_at: "2026-07-11 15:30:22", merchant_name: "다이소 신천역점", amount: 18000 },
        { id: "card-5", card_no: "5202-****-****-8810", approved_at: "2026-07-10 10:15:00", merchant_name: "Wework 공유오피스", amount: 350000 }
      ];

      const classified = mockList.map(item => {
        const match = classifyMerchant(item.merchant_name);
        return {
          ...item,
          category: match.name,
          account_code: match.code,
          account_name: match.name
        };
      });

      setCardTxList(classified);
      // Select all by default
      const defaultSelected: Record<string, boolean> = {};
      classified.forEach(c => {
        if (!sentTxIds[c.id]) defaultSelected[c.id] = true;
      });
      setSelectedTxIds(defaultSelected);
      setCardLoading(false);
      toast.success("코드에프 카드 API 연동 데이터 스크래핑 성공!");
    }, 1200);
  };

  // 5. Post selected card tx to journal entries
  const handlePostJournalEntries = async () => {
    const selectedTxs = cardTxList.filter(tx => selectedTxIds[tx.id] && !sentTxIds[tx.id]);
    if (selectedTxs.length === 0) {
      toast.error("전송할 카드 승인내역을 선택해 주세요.");
      return;
    }

    try {
      const token = await auth.currentUser?.getIdToken();
      // Map to General Ledger schema
      const journalBody = selectedTxs.map(tx => ({
        date: tx.approved_at.split(' ')[0],
        description: `[카드승인] ${tx.merchant_name}`,
        debit_account: tx.account_code || "850",
        debit_amount: tx.amount,
        credit_account: "253", // 미지급금
        credit_amount: tx.amount,
        client_name: tx.merchant_name,
        memo: `카드승인전표 자동 전송 (${tx.card_no})`
      }));

      const res = await fetch('/api/finance/journal-entries', {
        method: "POST",
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}` 
        },
        body: JSON.stringify(journalBody)
      });

      if (!res.ok) throw new Error("전표 전송 실패");

      // Mark as sent
      const nextSent = { ...sentTxIds };
      selectedTxs.forEach(tx => nextSent[tx.id] = true);
      setSentTxIds(nextSent);
      
      // Clear selected
      setSelectedTxIds({});
      toast.success(`${selectedTxs.length}건의 카드 전표가 스마트 회계 대장에 성공적으로 병렬 전입되었습니다!`);
    } catch (e: any) {
      toast.error("전표 연동 실패: " + e.message);
    }
  };

  // Weather Icon Helpers
  const getWeatherIcon = (condition: string) => {
    switch (condition) {
      case 'Clear':
        return <Sun className="w-16 h-16 text-yellow-500 animate-pulse" />;
      case 'Clouds':
        return <Cloud className="w-16 h-16 text-gray-400" />;
      case 'Rain':
      case 'Drizzle':
        return <CloudRain className="w-16 h-16 text-blue-500" />;
      case 'Thunderstorm':
        return <CloudLightning className="w-16 h-16 text-purple-600 animate-bounce" />;
      default:
        return <Sun className="w-16 h-16 text-yellow-500" />;
    }
  };

  const getWeatherText = (condition: string) => {
    switch (condition) {
      case 'Clear': return '맑음';
      case 'Clouds': return '흐림';
      case 'Rain': return '비';
      case 'Snow': return '눈';
      case 'Thunderstorm': return '뇌우';
      case 'Drizzle': return '이슬비';
      default: return '보통';
    }
  };

  return (
    <div className="w-full max-w-[95%] mx-auto p-4 md:p-8 space-y-6 pb-24">
      <header className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4 border-b pb-4">
        <div>
          <h1 className="text-3xl font-black text-neutral-900 dark:text-white flex items-center gap-3">
            <Calculator className="w-9 h-9 text-blue-600" />
            {t('금융 및 세무 통합관리')}</h1>
          <p className="text-sm text-neutral-500 mt-1.5">
            {t('국세청 중계 API, 카드 내역 스크래핑 분류 및 계좌 실시간 조회를 제공하는 스마트 통합 대시보드입니다.')}</p>
        </div>
        <Link href="/finance/journal-entries" className="flex items-center gap-2 text-xs font-bold text-neutral-600 hover:text-blue-600 bg-neutral-100 hover:bg-blue-50 px-3 py-2 rounded-xl transition">
          <ArrowLeft className="w-4 h-4" /> {t('일반전표 화면 복귀')}</Link>
      </header>

      {/* 데모 모드 배너: API 미등록 시 */}
      {isDemoMode && (
        <div className="flex items-center gap-3 p-4 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40 rounded-2xl">
          <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-amber-800 dark:text-amber-300">{t('데모 모드 동작 중 &mdash; API 미연동 상태')}</p>
            <p className="text-xs text-amber-600 dark:text-amber-400 mt-0.5">{t('실제 데이터는 불러오지 않습니다. 설정 &gt; API 연동 관리에서 API Key를 등록하면 실제 데이터가 연동됩니다.')}</p>
          </div>
          <Link href="/settings" className="shrink-0 text-xs font-bold text-amber-700 hover:text-amber-900 underline">{t('API 설정')}</Link>
        </div>
      )}

      {/* 탭 스위치단 - 데모 모드이면 전체 탭 표시 */}
      <div className="flex gap-2 border-b overflow-x-auto pb-1 shrink-0">
        {(isDemoMode || apiSettings?.weather_api?.enabled) && (
          <button onClick={() => setActiveTab("weather")} className={`px-5 py-3 rounded-t-xl font-bold text-sm transition-all whitespace-nowrap ${activeTab === "weather" ? "border-b-2 border-blue-600 text-blue-600" : "text-neutral-500 hover:text-neutral-800"}`}>
            {t('☀️ 실시간 지점 날씨')}</button>
        )}
        {(isDemoMode || apiSettings?.tax_invoice_api?.enabled) && (
          <button onClick={() => setActiveTab("invoice")} className={`px-5 py-3 rounded-t-xl font-bold text-sm transition-all whitespace-nowrap ${activeTab === "invoice" ? "border-b-2 border-blue-600 text-blue-600" : "text-neutral-500 hover:text-neutral-800"}`}>
            {t('📄 세금계산서/현금영수증')}</button>
        )}
        {(isDemoMode || apiSettings?.card_api?.enabled) && (
          <button onClick={() => setActiveTab("card")} className={`px-5 py-3 rounded-t-xl font-bold text-sm transition-all whitespace-nowrap ${activeTab === "card" ? "border-b-2 border-blue-600 text-blue-600" : "text-neutral-500 hover:text-neutral-800"}`}>
            {t('💳 카드전표 자동분류')}</button>
        )}
        {(isDemoMode || apiSettings?.bank_api?.enabled) && (
          <button onClick={() => setActiveTab("bank")} className={`px-5 py-3 rounded-t-xl font-bold text-sm transition-all whitespace-nowrap ${activeTab === "bank" ? "border-b-2 border-blue-600 text-blue-600" : "text-neutral-500 hover:text-neutral-800"}`}>
            {t('🏦 계좌 잔액/거래 조회')}</button>
        )}
      </div>

      <div className="mt-4">
        {/* --- Tab 1: Weather --- */}
        {activeTab === "weather" && (isDemoMode || apiSettings?.weather_api?.enabled) && (
          <div className="grid md:grid-cols-3 gap-6">
            <div className="md:col-span-1 bg-gradient-to-br from-blue-500 to-indigo-600 p-6 rounded-3xl text-white shadow-lg relative overflow-hidden flex flex-col justify-between min-h-[220px]">
              <div className="absolute right-0 top-0 opacity-15">
                <Sun className="w-40 h-40" />
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-extrabold text-lg text-blue-100">{weather?.cityName || '조회 중'}</h3>
                  <p className="text-xs text-blue-200 mt-0.5">{t('실시간 기상청 좌표 기준 예보')}</p>
                </div>
                {!apiSettings.weather_api.api_key && (
                  <span className="bg-yellow-400 text-neutral-900 text-[10px] font-bold px-2 py-0.5 rounded-full">{t('데모 데이터')}</span>
                )}
              </div>
              {weatherLoading ? (
                <div className="flex justify-center my-6">
                  <RefreshCw className="w-10 h-10 animate-spin text-white" />
                </div>
              ) : (
                <div className="flex items-center justify-between my-4">
                  <div>
                    <div className="text-5xl font-black">{weather?.temp}°C</div>
                    <div className="text-sm font-semibold opacity-90 mt-1">{getWeatherText(weather?.condition ?? 'Clear')}</div>
                  </div>
                  <div>
                    {getWeatherIcon(weather?.condition ?? 'Clear')}
                  </div>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2 text-xs border-t border-white/20 pt-4 opacity-90">
                <div>{t('습도:')}<strong>{weather?.humidity}%</strong></div>
                <div>{t('풍속:')}<strong>{weather?.windSpeed} m/s</strong></div>
              </div>
            </div>

            <div className="md:col-span-2 bg-white dark:bg-neutral-900 p-6 border rounded-3xl shadow-sm space-y-4">
              <h3 className="font-black text-lg text-neutral-950 dark:text-white">{t('실시간 기상청 연동 정보')}</h3>
              <p className="text-sm text-neutral-500 leading-relaxed">
                {t('관리자 페이지에 등록된')}<strong>OpenWeatherMap API Key</strong>{t('를 활용해 물류 창고 및 지점 좌표(서울 기준 nx=60, ny=127)의 날씨를 매시간 실시간 조회합니다.')}<br />
                {t('날씨 데이터는 근태 달력 및 배송 물류 예측 캘린더와 즉각 연계하여 외부 기후 변화에 민감한 납품 일정을 통제하는 데 사용됩니다.')}</p>
              <div className="flex gap-2">
                <button onClick={loadWeather} className="flex items-center gap-1.5 px-4 py-2 border rounded-xl hover:bg-neutral-50 dark:hover:bg-neutral-800 text-xs font-bold transition">
                  <RefreshCw className="w-3.5 h-3.5" /> {t('기상 정보 새로고침')}</button>
              </div>
            </div>
          </div>
        )}

        {/* --- Tab 2: Tax Invoice --- */}
        {activeTab === "invoice" && apiSettings?.tax_invoice_api?.enabled && (
          <div className="grid md:grid-cols-3 gap-6">
            <div className="md:col-span-1 bg-white dark:bg-neutral-900 p-6 border rounded-3xl shadow-sm h-fit">
              <h3 className="font-black text-lg text-neutral-950 dark:text-white mb-4">{t('세금계산서/영수증 모의 발행')}</h3>
              <form onSubmit={handleIssueInvoice} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-neutral-500 mb-1">{t('구분')}</label>
                  <select value={invoiceForm.type} onChange={e => setInvoiceForm({...invoiceForm, type: e.target.value})} className="w-full p-2.5 border rounded-xl bg-neutral-50 dark:bg-neutral-950 text-sm">
                    <option value={t('매출')}>{t('매출 세금계산서')}</option>
                    <option value={t('매입')}>{t('매입 세금계산서')}</option>
                    <option value={t('현금영수증')}>{t('현금영수증(지출증빙)')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-neutral-500 mb-1">{t('상호명(가맹점)')}</label>
                  <input type="text" required value={invoiceForm.client} onChange={e => setInvoiceForm({...invoiceForm, client: e.target.value})} placeholder={t('예: (주)한국물류')} className="w-full p-2.5 border rounded-xl bg-neutral-50 dark:bg-neutral-950 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-neutral-500 mb-1">{t('총 공급금액(부가세 포함)')}</label>
                  <input type="number" required value={invoiceForm.amount} onChange={e => setInvoiceForm({...invoiceForm, amount: e.target.value})} placeholder={t('금액 입력')} className="w-full p-2.5 border rounded-xl bg-neutral-50 dark:bg-neutral-950 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-neutral-500 mb-1">{t('승인결과 전송 이메일')}</label>
                  <input type="email" value={invoiceForm.email} onChange={e => setInvoiceForm({...invoiceForm, email: e.target.value})} placeholder={t('이메일 입력')} className="w-full p-2.5 border rounded-xl bg-neutral-50 dark:bg-neutral-950 text-sm" />
                </div>
                <button type="submit" disabled={invoiceSubmitting} className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-sm transition active:scale-95 flex items-center justify-center gap-1.5 shadow-sm shadow-blue-600/10">
                  <Send className="w-4 h-4" /> {invoiceSubmitting ? "국세청 전송 승인 대기 중..." : "국세청 전송 모의 발행"}
                </button>
              </form>
            </div>

            <div className="md:col-span-2 bg-white dark:bg-neutral-900 p-6 border rounded-3xl shadow-sm space-y-4">
              <div className="flex items-center justify-between border-b pb-3">
                <h3 className="font-black text-lg text-neutral-950 dark:text-white">{t('국세청 중계 발행 이력 (팝빌 샌드박스)')}</h3>
                <span className="bg-green-50 text-green-700 text-[10px] font-bold px-2 py-0.5 rounded-full">{t('연동 정상')}</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-center border-collapse">
                  <thead>
                    <tr className="bg-neutral-50 dark:bg-neutral-800 text-neutral-500">
                      <th className="p-3">{t('일자')}</th>
                      <th className="p-3">{t('발행 코드')}</th>
                      <th className="p-3">{t('구분')}</th>
                      <th className="p-3">{t('거래처')}</th>
                      <th className="p-3 text-right">{t('공급가액')}</th>
                      <th className="p-3 text-right">{t('세액')}</th>
                      <th className="p-3">{t('국세청 승인상태')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {taxInvoices.map((inv) => (
                      <tr key={inv.id} className="border-b hover:bg-neutral-50 dark:hover:bg-neutral-800/40">
                        <td className="p-3 font-medium">{inv.date}</td>
                        <td className="p-3 font-semibold text-blue-600">{inv.id}</td>
                        <td className="p-3">
                          <span className={`px-2 py-0.5 rounded text-xs font-bold ${inv.type === '매출' ? 'bg-blue-50 text-blue-600' : 'bg-orange-50 text-orange-600'}`}>{inv.type}</span>
                        </td>
                        <td className="p-3 text-left font-medium">{inv.client}</td>
                        <td className="p-3 text-right font-semibold">{Number(inv.supply_amount).toLocaleString()}{t('원')}</td>
                        <td className="p-3 text-right font-medium text-neutral-500">{Number(inv.tax_amount).toLocaleString()}{t('원')}</td>
                        <td className="p-3 text-xs">
                          <div className="flex flex-col items-center">
                            <span className="text-green-600 font-bold flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> {t('승인완료')}</span>
                            <span className="text-[9px] text-neutral-400 mt-0.5 select-all">{inv.app_no}</span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* --- Tab 3: Card Classifier --- */}
        {activeTab === "card" && apiSettings?.card_api?.enabled && (
          <div className="space-y-6">
            <div className="bg-white dark:bg-neutral-900 p-6 border rounded-3xl shadow-sm flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
              <div className="space-y-1">
                <h3 className="font-black text-lg text-neutral-950 dark:text-white flex items-center gap-2">
                  <CreditCard className="w-5 h-5 text-blue-600" />
                  {t('코드에프 신용카드 스크래핑 연동')}</h3>
                <p className="text-sm text-neutral-500">
                  {t('회사 카드 승인 내역을 API로 읽어와 가맹점 상호명을 판별해 계정과목을 자동 분류합니다.')}</p>
              </div>
              <div className="flex gap-2">
                <button onClick={fetchCardTransactions} disabled={cardLoading} className="flex items-center gap-1.5 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition shadow-sm">
                  <RefreshCw className={`w-4 h-4 ${cardLoading ? 'animate-spin' : ''}`} /> {cardLoading ? "코드에프 데이터 스크래핑 중..." : "신용카드 내역 가져오기"}
                </button>
                {cardTxList.length > 0 && (
                  <button onClick={handlePostJournalEntries} className="flex items-center gap-1.5 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition shadow-sm">
                    <Send className="w-4 h-4" /> {t('선택한')}{cardTxList.filter(tx => selectedTxIds[tx.id]).length}{t('건 일반전표 일괄 전송')}</button>
                )}
              </div>
            </div>

            {cardTxList.length > 0 ? (
              <div className="bg-white dark:bg-neutral-900 p-6 border rounded-3xl shadow-sm space-y-4">
                <div className="flex items-center justify-between border-b pb-3">
                  <div className="font-bold text-neutral-900 dark:text-white">{t('가맹점 승인 내역 (')}{cardTxList.length}{t('건)')}</div>
                  <div className="text-xs text-blue-600 font-bold">{t('* 전송하려는 내역을 체크하여 회계 대장으로 바로 밀어넣습니다.')}</div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-center border-collapse">
                    <thead>
                      <tr className="bg-neutral-50 dark:bg-neutral-800 text-neutral-500">
                        <th className="p-3 w-10">
                          <input type="checkbox" onChange={e => {
                            const nextSel = {};
                            if (e.target.checked) {
                              cardTxList.forEach(tx => { if(!sentTxIds[tx.id]) nextSel[tx.id] = true; });
                            }
                            setSelectedTxIds(nextSel);
                          }} checked={cardTxList.filter(tx => !sentTxIds[tx.id]).every(tx => selectedTxIds[tx.id])} />
                        </th>
                        <th className="p-3">{t('승인 일시')}</th>
                        <th className="p-3">{t('카드 번호')}</th>
                        <th className="p-3">{t('가맹점명')}</th>
                        <th className="p-3 text-right">{t('사용 금액')}</th>
                        <th className="p-3">{t('자동 식별 계정')}</th>
                        <th className="p-3">{t('분개 전송')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cardTxList.map((tx) => (
                        <tr key={tx.id} className="border-b hover:bg-neutral-50 dark:hover:bg-neutral-800/40">
                          <td className="p-3">
                            {!sentTxIds[tx.id] && (
                              <input type="checkbox" checked={!!selectedTxIds[tx.id]} onChange={e => {
                                setSelectedTxIds(prev => ({ ...prev, [tx.id]: e.target.checked }));
                              }} />
                            )}
                          </td>
                          <td className="p-3 text-neutral-500 font-medium">{tx.approved_at}</td>
                          <td className="p-3 font-medium text-neutral-600">{tx.card_no}</td>
                          <td className="p-3 font-bold text-left">{tx.merchant_name}</td>
                          <td className="p-3 text-right font-bold text-neutral-900 dark:text-neutral-100">{Number(tx.amount).toLocaleString()}{t('원')}</td>
                          <td className="p-3">
                            <span className="bg-blue-50 text-blue-700 text-xs font-bold px-2.5 py-1 rounded-full border border-blue-100">
                              {tx.account_name} ({tx.account_code})
                            </span>
                          </td>
                          <td className="p-3">
                            {sentTxIds[tx.id] ? (
                              <span className="text-green-600 font-bold flex items-center justify-center gap-1 text-xs"><Check className="w-3.5 h-3.5" /> {t('대장전송 완료')}</span>
                            ) : (
                              <span className="text-neutral-400 text-xs font-medium">{t('대기')}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="bg-white dark:bg-neutral-900 border rounded-3xl p-12 text-center text-neutral-400 space-y-4">
                <Layers className="w-12 h-12 mx-auto text-neutral-300" />
                <p className="font-bold">{t('스크래핑된 카드 결제 내역이 없습니다.')}</p>
                <p className="text-xs text-neutral-500">{t('상단의 [신용카드 내역 가져오기] 버튼을 눌러 코드에프 API 데이터를 호출하십시오.')}</p>
              </div>
            )}
          </div>
        )}

        {/* --- Tab 4: Bank Account --- */}
        {activeTab === "bank" && apiSettings?.bank_api?.enabled && (
          <div className="space-y-6">
            <div className="grid md:grid-cols-3 gap-6">
              {bankAccounts.map((acc, idx) => (
                <div key={idx} className="bg-white dark:bg-neutral-900 border rounded-3xl p-6 shadow-sm flex flex-col justify-between min-h-[140px] hover:border-blue-500 transition-colors">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Landmark className="w-5 h-5 text-blue-600" />
                      <span className="font-black text-neutral-900 dark:text-white">{acc.bank}</span>
                    </div>
                    <span className="text-[10px] text-neutral-400">{acc.type}</span>
                  </div>
                  <div className="my-4">
                    <div className="text-xs text-neutral-400 mb-1 select-all">{acc.account_no}</div>
                    <div className="text-2xl font-black text-neutral-900 dark:text-white">{Number(acc.balance).toLocaleString()}{t('원')}</div>
                  </div>
                  <div className="text-[10px] text-neutral-400 text-right">{t('최근 업데이트:')}{acc.updated}</div>
                </div>
              ))}
            </div>

            <div className="bg-white dark:bg-neutral-900 p-6 border rounded-3xl shadow-sm space-y-4">
              <h3 className="font-black text-lg text-neutral-950 dark:text-white border-b pb-3">{t('실시간 계좌 입출금 거래 내역 (코드에프 연동)')}</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-center border-collapse">
                  <thead>
                    <tr className="bg-neutral-50 dark:bg-neutral-800 text-neutral-500">
                      <th className="p-3">{t('거래 일시')}</th>
                      <th className="p-3">{t('해당 계좌')}</th>
                      <th className="p-3 text-left">{t('거래 적요 (보낸이/받는이)')}</th>
                      <th className="p-3 text-right">{t('거래 금액')}</th>
                      <th className="p-3">{t('구분')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bankHistory.map((hist, idx) => (
                      <tr key={idx} className="border-b hover:bg-neutral-50 dark:hover:bg-neutral-800/40">
                        <td className="p-3 text-neutral-500 font-medium">{hist.date}</td>
                        <td className="p-3 font-semibold">{hist.bank}</td>
                        <td className="p-3 text-left font-medium">{hist.desc}</td>
                        <td className="p-3 text-right font-bold text-neutral-900 dark:text-neutral-100">
                          <span className={hist.amount > 0 ? 'text-blue-600' : 'text-red-500'}>
                            {hist.amount > 0 ? '+' : ''}{Number(hist.amount).toLocaleString()}{t('원')}</span>
                        </td>
                        <td className="p-3">
                          <span className={`px-2 py-0.5 rounded text-xs font-bold ${hist.type === '입금' ? 'bg-blue-50 text-blue-600' : 'bg-red-50 text-red-500'}`}>{hist.type}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
