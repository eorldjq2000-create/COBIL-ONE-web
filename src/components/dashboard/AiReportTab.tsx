"use client";

import React, { useState, useEffect } from "react";
import { 
  FileText, Lock, ToggleLeft, ToggleRight, Sparkles, Calendar, Download, 
  AlertCircle, Building2, Package, ShoppingBag, Factory, Truck, DollarSign, Users, ShieldAlert 
} from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from "sonner";
import { doc, collection, onSnapshot } from "firebase/firestore";
import { db, auth } from "@/lib/firebase";

interface AiReportTabProps {
  appUser: any;
}

export interface Live7ModuleMetrics {
  warehouse: { totalVal: number; lowStockCnt: number };
  sales: { totalSales: number; unpaidAR: number };
  production: { mpsQty: number; activeOrders: number };
  scm: { poCnt: number; delayedPoCnt: number };
  finance: { balance: number; estTax: number };
  hr: { manHours: number; laborCost: number };
  collaboration: { activeTasks: number; pendingApprovals: number };
}

export default function AiReportTab({ appUser }: AiReportTabProps) {
  const { t, formatCurrency } = useLanguage();
  const [isAutoReportEnabled, setIsAutoReportEnabled] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // 7대 핵심 모듈 실시간 Firestore 집계 상태
  const [metrics, setMetrics] = useState<Live7ModuleMetrics>({
    warehouse: { totalVal: 0, lowStockCnt: 0 },
    sales: { totalSales: 0, unpaidAR: 0 },
    production: { mpsQty: 0, activeOrders: 0 },
    scm: { poCnt: 0, delayedPoCnt: 0 },
    finance: { balance: 5000000, estTax: 0 },
    hr: { manHours: 0, laborCost: 0 },
    collaboration: { activeTasks: 0, pendingApprovals: 0 }
  });

  const isMaster = appUser?.role === "master";

  // 7대 핵심 모듈 Firestore DB 실시간 집계 연동
  useEffect(() => {
    if (!appUser?.company_code) {
      setLoading(false);
      return;
    }
    const compCode = appUser.company_code;

    // 0. 회사 설정 집계 (AI 리포트 설정 등)
    const unsubCompany = onSnapshot(doc(db, "Companies", compCode), (snap) => {
      if (snap.exists()) {
        setIsAutoReportEnabled(!!snap.data().auto_ai_report_enabled);
      }
    });

    // 1. 창고/재고 집계
    const unsubInv = onSnapshot(collection(db, "Companies", compCode, "Inventory"), (snap) => {
      let totalVal = 0;
      let lowStock = 0;
      snap.docs.forEach(d => {
        const data = d.data();
        const qty = Number(data.quantity || data.stock || 0);
        const price = Number(data.price || data.unit_price || 0);
        totalVal += qty * price;
        if (qty <= Number(data.min_threshold || 5)) lowStock++;
      });
      setMetrics(prev => ({ ...prev, warehouse: { totalVal, lowStockCnt: lowStock } }));
    }, err => console.error("Inventory aggregate error:", err));

    // 2. 영업/수주 집계
    const unsubSales = onSnapshot(collection(db, "Companies", compCode, "SalesOrders"), (snap) => {
      let sales = 0;
      let unpaid = 0;
      snap.docs.forEach(d => {
        const data = d.data();
        sales += Number(data.total_amount || 0);
        unpaid += Number(data.unpaid_amount || data.total_amount || 0);
      });
      setMetrics(prev => ({ ...prev, sales: { totalSales: sales, unpaidAR: unpaid } }));
    }, err => console.error("SalesOrders aggregate error:", err));

    // 3. 생산/MPS 집계
    const unsubProd = onSnapshot(collection(db, "Companies", compCode, "ProductionOrders"), (snap) => {
      let mps = 0;
      let active = 0;
      snap.docs.forEach(d => {
        const data = d.data();
        mps += Number(data.target_qty || data.quantity || 0);
        if (data.status === "IN_PROGRESS" || data.status === "PLANNED") active++;
      });
      setMetrics(prev => ({ ...prev, production: { mpsQty: mps, activeOrders: active } }));
    }, err => console.error("ProductionOrders aggregate error:", err));

    // 4. 구매/SCM 집계
    const unsubScm = onSnapshot(collection(db, "Companies", compCode, "PurchaseOrders"), (snap) => {
      let poCnt = snap.docs.length;
      let delayed = snap.docs.filter(d => d.data().status === "DELAYED" || d.data().status === "PENDING").length;
      setMetrics(prev => ({ ...prev, scm: { poCnt, delayedPoCnt: delayed } }));
    }, err => console.error("PurchaseOrders aggregate error:", err));

    // 5. 회계/자금 집계
    const unsubCash = onSnapshot(collection(db, "Companies", compCode, "CashFlows"), (snap) => {
      let totalIn = 0;
      let totalOut = 0;
      snap.docs.forEach(d => {
        const data = d.data();
        const amt = Number(data.amount || 0);
        if (data.type === "IN") totalIn += amt;
        else if (data.type === "OUT") totalOut += amt;
      });
      const bal = 5000000 + totalIn - totalOut;
      const tax = Math.round(totalIn * 0.1);
      setMetrics(prev => ({ ...prev, finance: { balance: bal, estTax: tax } }));
    }, err => console.error("CashFlows aggregate error:", err));

    // 6. 인사/근태 WBS 실공수 집계
    const unsubHr = onSnapshot(collection(db, "Companies", compCode, "Timesheets"), (snap) => {
      let totalSec = 0;
      snap.docs.forEach(d => {
        totalSec += Number(d.data().elapsedSeconds || 0);
      });
      const hours = parseFloat((totalSec / 3600).toFixed(1));
      const cost = Math.round(hours * 25000);
      setMetrics(prev => ({ ...prev, hr: { manHours: hours, laborCost: cost } }));
    }, err => console.error("Timesheets aggregate error:", err));

    // 7. 팀 협업 & 결재 대기 집계
    const unsubTask = onSnapshot(collection(db, "Companies", compCode, "Tasks"), (snap) => {
      const activeTasks = snap.docs.filter(d => d.data().status === "IN_PROGRESS").length;
      setMetrics(prev => ({ ...prev, collaboration: { ...prev.collaboration, activeTasks } }));
      setLoading(false);
    }, err => {
      console.error("Tasks aggregate error:", err);
      setLoading(false);
    });

    return () => {
      unsubCompany();
      unsubInv();
      unsubSales();
      unsubProd();
      unsubScm();
      unsubCash();
      unsubHr();
      unsubTask();
    };
  }, [appUser?.company_code]);

  const handleToggleAutoReport = async () => {
    const nextState = !isAutoReportEnabled;
    setIsAutoReportEnabled(nextState);
    if (appUser?.company_code) {
      try {
        const token = await auth.currentUser?.getIdToken();
        const res = await fetch("/api/settings/auto-report", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
          body: JSON.stringify({ auto_ai_report_enabled: nextState })
        });
        if (!res.ok) throw new Error("API failed");
        toast.success(nextState ? t('매일 아침 8시 AI 정기 브리핑 구동이 시작되었습니다.') : t('AI 정기 브리핑 구동이 중지되었습니다. (잠금 상태)'));
      } catch (err) {
        console.error(err);
      }
    }
  };

  // PDF 다운로드 (구동 완료 시만 출력)
  const handleDownloadPdf = () => {
    if (!isAutoReportEnabled) {
      toast.error(t('AI 정기 브리핑이 구동 상태일 때만 PDF를 출력할 수 있습니다.'));
      return;
    }
    setDownloadingId("current-report");
    const companyName = appUser?.company_name || t("코빌원");
    const dateStr = new Date().toLocaleDateString("ko-KR", { year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' });

    const htmlContent = `
<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <title>${t('경영진 브리핑 리포트')} - ${dateStr}</title>
  <style>
    @page { size: A4; margin: 15mm; }
    * { box-sizing: border-box; font-family: 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif; }
    body { color: #0f172a; background: #fff; padding: 0; margin: 0; }
    .header { background: #1e1b4b; color: #fff; padding: 24px 28px; border-radius: 12px; margin-bottom: 20px; }
    .header h1 { margin: 0 0 4px; font-size: 20px; font-weight: 900; letter-spacing: -0.5px; }
    .header p { margin: 0; font-size: 11px; opacity: 0.8; }
    .badge { display: inline-block; background: #3730a3; color: #e0e7ff; border-radius: 4px; padding: 3px 8px; font-size: 10px; font-weight: 700; margin-top: 10px; }
    .meta { display: flex; align-items: center; justify-content: space-between; margin-bottom: 20px; font-size: 11px; color: #475569; border-bottom: 1px solid #e2e8f0; padding-bottom: 10px; }
    .meta strong { color: #0f172a; }
    .section-title { font-size: 12px; font-weight: 800; color: #312e81; text-transform: uppercase; margin-bottom: 12px; padding-left: 8px; border-left: 3px solid #4338ca; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 20px; }
    .card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px; }
    .card label { display: block; font-size: 10px; font-weight: 800; color: #6366f1; margin-bottom: 4px; text-transform: uppercase; }
    .card span { font-size: 13px; font-weight: 800; color: #0f172a; font-family: monospace; }
    .footer { margin-top: 30px; border-top: 1px solid #e2e8f0; padding-top: 12px; display: flex; justify-content: space-between; font-size: 10px; color: #94a3b8; }
    @media print {
      body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  </style>
</head>
<body>
  <div class="header">
    <h1>${t('AI 경영진 정기 브리핑 리포트')}</h1>
    <p>${companyName} - ${t('COBIL-ONE ERP 7대 대시보드 실시간 DB 자동 집계')}</p>
    <div class="badge">${t('MASTER ONLY / Real-time Live DB Summary')}</div>
  </div>
  <div class="meta">
    <span>${t('기준 일시')}: <strong>${dateStr} ${t('08:00 정기 브리핑')}</strong></span>
    <span>${t('소진 토큰')}: <strong>-10 ${t('Tokens')}</strong></span>
  </div>

  <div class="section-title">${t('전사 7대 핵심 모듈 대시보드 실시간 실데이터 현황')}</div>
  <div class="grid">
    <div class="card">
      <label>${t('1. 재고 & 창고 (Warehouse)')}</label>
      <span>${t('총 재고 자산')}: ${formatCurrency ? formatCurrency(metrics.warehouse.totalVal) : `${formatCurrency(metrics.warehouse.totalVal)}`} (${t('안전재고 미달')}: ${metrics.warehouse.lowStockCnt}${t('건')})</span>
    </div>
    <div class="card">
      <label>${t('2. 영업 & 수주 (Sales)')}</label>
      <span>${t('수주 총액')}: ${formatCurrency ? formatCurrency(metrics.sales.totalSales) : `${formatCurrency(metrics.sales.totalSales)}`} (${t('미수금 잔액')}: ${formatCurrency ? formatCurrency(metrics.sales.unpaidAR) : `${formatCurrency(metrics.sales.unpaidAR)}`})</span>
    </div>
    <div class="card">
      <label>${t('3. 생산 & MPS (Production)')}</label>
      <span>${t('MPS 계획 수량')}: ${metrics.production.mpsQty.toLocaleString()} ${t('EA')} (${t('진행 공정 오더')}: ${metrics.production.activeOrders}${t('건')})</span>
    </div>
    <div class="card">
      <label>${t('4. 구매 & SCM (SCM)')}</label>
      <span>${t('원자재 발주 체결')}: ${metrics.scm.poCnt}${t('건')} (${t('미입고 지연 리스크')}: ${metrics.scm.delayedPoCnt}${t('건')})</span>
    </div>
    <div class="card">
      <label>${t('5. 회계 & 자금 (Finance)')}</label>
      <span>${t('현재 총 가용 자금')}: ${formatCurrency ? formatCurrency(metrics.finance.balance) : `${formatCurrency(metrics.finance.balance)}`} (${t('추정 부가가치세')}: ${formatCurrency ? formatCurrency(metrics.finance.estTax) : `${formatCurrency(metrics.finance.estTax)}`})</span>
    </div>
    <div class="card">
      <label>${t('6. 인사 & 근태 (HR)')}</label>
      <span>${t('WBS 실공수')}: ${metrics.hr.manHours} ${t('시간')} (${t('산정 인건비')}: ${formatCurrency ? formatCurrency(metrics.hr.laborCost) : `${formatCurrency(metrics.hr.laborCost)}`})</span>
    </div>
    <div class="card" style="grid-column: span 2;">
      <label>${t('7. 팀 협업 & 결재 (Collaboration)')}</label>
      <span>${t('진행 중인 팀 Task')}: ${metrics.collaboration.activeTasks}${t('건')} (${t('결재 대기')}: ${metrics.collaboration.pendingApprovals}${t('건')})</span>
    </div>
  </div>

  <div class="footer">
    <span>${t('본 리포트는 COBIL-ONE ERP AI가 자동 생성한 기밀 문서입니다. 무단 배포를 금합니다.')}</span>
    <span>${t('출력 일자')}: ${new Date().toLocaleDateString("ko-KR")}</span>
  </div>
</body>
</html>`;

    const printWindow = window.open("", "_blank", "width=800,height=700");
    if (!printWindow) {
      toast.error(t("팝업이 차단되었습니다. 브라우저 팝업 허용 후 다시 시도해 주세요."));
      setDownloadingId(null);
      return;
    }
    printWindow.document.write(htmlContent);
    printWindow.document.close();

    printWindow.onload = () => {
      printWindow.focus();
      printWindow.print();
      setDownloadingId(null);
    };
  };

  if (!isMaster) {
    return (
      <div className="p-8 text-center bg-neutral-50 dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 space-y-3">
        <Lock className="w-8 h-8 text-neutral-400 mx-auto" />
        <h3 className="font-extrabold text-base text-neutral-800 dark:text-neutral-200">
          {t('경영진 전용 보안 영역')}
        </h3>
        <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-md mx-auto">
          {t('매일 아침 8시 AI 정기 경영 브리핑 리포트는 최고 관리자(대표 계정)만 조회할 수 있습니다.')}
        </p>
      </div>
    );
  }

  const currentDateStr = new Date().toLocaleDateString("ko-KR", { year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' });

  return (
    <div className="p-6 bg-white dark:bg-neutral-900 rounded-2xl border border-purple-200 dark:border-purple-900/40 space-y-6 shadow-sm" style={{ fontFamily: 'var(--font-chosungu), sans-serif' }}>
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-purple-100 dark:border-purple-900/40 pb-4">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-purple-600 text-white rounded-xl shadow-md">
            <Sparkles className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-black text-neutral-900 dark:text-white">
              {t('경영진 전용 매일 아침 8시 AI 정기 브리핑 리포트')}
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">
              {t('7대 대시보드 ERP 데이터를 AI가 매일 자동 집계하여 전사 현황을 브리핑해 드립니다. (1회당 10 AI Tokens 차감)')}
            </p>
          </div>
        </div>

        <button
          onClick={handleToggleAutoReport}
          className="flex items-center gap-2 px-4 py-2 bg-purple-50 dark:bg-purple-950/50 hover:bg-purple-100 border border-purple-200 dark:border-purple-800 rounded-xl transition text-xs font-bold text-purple-900 dark:text-purple-300 shrink-0"
        >
          {isAutoReportEnabled ? (
            <>
              <ToggleRight className="w-6 h-6 text-purple-600 dark:text-purple-400" />
              <span>{t('매일 08:00 자동 발송 ON (구동 중)')}</span>
            </>
          ) : (
            <>
              <ToggleLeft className="w-6 h-6 text-neutral-400" />
              <span className="text-rose-600 dark:text-rose-400 flex items-center gap-1 font-extrabold">
                <Lock className="w-3.5 h-3.5" />
                {t('미구동 (잠금 상태)')}
              </span>
            </>
          )}
        </button>
      </div>

      <div className="space-y-4">
        {loading ? (
          <div className="h-24 bg-neutral-100 dark:bg-neutral-800 rounded-xl animate-pulse" />
        ) : !isAutoReportEnabled ? (
          /* 구동 안 했을 때의 잠금 표시 (Lock State) */
          <div className="p-8 text-center bg-rose-50/40 dark:bg-rose-950/20 rounded-2xl border border-dashed border-rose-200 dark:border-rose-900/40 space-y-3">
            <div className="p-3 bg-rose-100 dark:bg-rose-950 text-rose-600 dark:text-rose-400 rounded-full w-12 h-12 mx-auto flex items-center justify-center">
              <Lock className="w-6 h-6" />
            </div>
            <h4 className="text-base font-extrabold text-neutral-900 dark:text-white">
              {t('AI 정기 브리핑 리포트 미구동 (잠금)')}
            </h4>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-md mx-auto">
              {t('현재 매일 아침 8시 AI 정기 브리핑 리포트 구동이 OFF 상태로 잠겨 있습니다. 상단 토글 버튼을 눌러 구동을 시작하세요.')}
            </p>
          </div>
        ) : (
          /* 구동 상태 일 때의 7대 모듈 실시간 DB 집계 그리드 리포트 */
          <div className="p-5 bg-purple-50/40 dark:bg-purple-950/20 rounded-2xl border border-purple-100 dark:border-purple-900/30 space-y-4 text-sm">
            <div className="flex items-center justify-between font-bold text-neutral-800 dark:text-neutral-200 border-b border-purple-100 dark:border-purple-900/20 pb-3">
              <span className="flex items-center gap-1.5 font-extrabold text-purple-900 dark:text-purple-300 text-base">
                <Calendar className="w-5 h-5 text-purple-600" />
                {currentDateStr} {t('아침 08:00 정기 브리핑 (실시간 DB 집계 구동 중)')}
              </span>
              <div className="flex items-center gap-3">
                <span className="text-sm font-mono text-purple-600 dark:text-purple-400">
                  -10 Tokens
                </span>
                <button
                  onClick={handleDownloadPdf}
                  disabled={downloadingId === "current-report"}
                  className="flex items-center gap-1 px-4 py-2 bg-white dark:bg-neutral-900 border border-purple-200 dark:border-purple-800 rounded-lg text-purple-700 dark:text-purple-300 text-sm font-bold hover:bg-purple-50 transition shadow-sm"
                >
                  <Download className="w-4 h-4" />
                  {downloadingId === "current-report" ? t('PDF 저장중...') : t('PDF 다운로드')}
                </button>
              </div>
            </div>

            {/* 7대 핵심 모듈 대시보드 실시간 DB 집계 그리드 */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 font-mono break-keep">
              <div className="p-4 md:p-5 bg-white dark:bg-neutral-900 rounded-xl border border-neutral-100 dark:border-neutral-800 space-y-2">
                <span className="text-sm font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-1.5 truncate">
                  <Package className="w-5 h-5 text-blue-500" /> {t('1. 재고 & 창고 (Warehouse)')}
                </span>
                <span className="font-bold text-gray-900 dark:text-white text-lg md:text-xl block truncate">
                  {formatCurrency ? formatCurrency(metrics.warehouse.totalVal) : `${formatCurrency(metrics.warehouse.totalVal)}`} 
                  <span className="text-sm font-medium text-red-500 ml-1.5">({t('미달')} {metrics.warehouse.lowStockCnt}{t('건')})</span>
                </span>
              </div>

              <div className="p-4 md:p-5 bg-white dark:bg-neutral-900 rounded-xl border border-neutral-100 dark:border-neutral-800 space-y-2">
                <span className="text-sm font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-1.5 truncate">
                  <ShoppingBag className="w-5 h-5 text-emerald-500" /> {t('2. 영업 & 수주 (Sales)')}
                </span>
                <span className="font-bold text-gray-900 dark:text-white text-lg md:text-xl block truncate">
                  {formatCurrency ? formatCurrency(metrics.sales.totalSales) : `${formatCurrency(metrics.sales.totalSales)}`}
                  <span className="text-sm font-medium text-neutral-500 dark:text-neutral-400 ml-1.5">({t('미수')} {formatCurrency ? formatCurrency(metrics.sales.unpaidAR) : `${formatCurrency(metrics.sales.unpaidAR)}`})</span>
                </span>
              </div>

              <div className="p-4 md:p-5 bg-white dark:bg-neutral-900 rounded-xl border border-neutral-100 dark:border-neutral-800 space-y-2">
                <span className="text-sm font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-1.5 truncate">
                  <Factory className="w-5 h-5 text-purple-500" /> {t('3. 생산 & MPS (Production)')}
                </span>
                <span className="font-bold text-gray-900 dark:text-white text-lg md:text-xl block truncate">
                  {metrics.production.mpsQty.toLocaleString()} {t('EA')}
                  <span className="text-sm font-medium text-purple-500 ml-1.5">({t('진행')} {metrics.production.activeOrders}{t('건')})</span>
                </span>
              </div>

              <div className="p-4 md:p-5 bg-white dark:bg-neutral-900 rounded-xl border border-neutral-100 dark:border-neutral-800 space-y-2">
                <span className="text-sm font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-1.5 truncate">
                  <Truck className="w-5 h-5 text-amber-500" /> {t('4. 구매 & SCM (SCM)')}
                </span>
                <span className="font-bold text-gray-900 dark:text-white text-lg md:text-xl block truncate">
                  {metrics.scm.poCnt}{t('건 발주 완료')}
                  <span className="text-sm font-medium text-rose-500 ml-1.5">({t('지연')} {metrics.scm.delayedPoCnt}{t('건')})</span>
                </span>
              </div>

              <div className="p-4 md:p-5 bg-white dark:bg-neutral-900 rounded-xl border border-neutral-100 dark:border-neutral-800 space-y-2">
                <span className="text-sm font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-1.5 truncate">
                  <DollarSign className="w-5 h-5 text-green-500" /> {t('5. 회계 & 자금 (Finance)')}
                </span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400 text-lg md:text-xl block truncate">
                  {formatCurrency ? formatCurrency(metrics.finance.balance) : `${formatCurrency(metrics.finance.balance)}`}
                  <span className="text-sm font-medium text-neutral-500 dark:text-neutral-400 ml-1.5">({t('부세')} {formatCurrency ? formatCurrency(metrics.finance.estTax) : `${formatCurrency(metrics.finance.estTax)}`})</span>
                </span>
              </div>

              <div className="p-4 md:p-5 bg-white dark:bg-neutral-900 rounded-xl border border-neutral-100 dark:border-neutral-800 space-y-2">
                <span className="text-sm font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-1.5 truncate">
                  <Users className="w-5 h-5 text-indigo-500" /> {t('6. 인사 & 근태 (HR)')}
                </span>
                <span className="font-bold text-gray-900 dark:text-white text-lg md:text-xl block truncate">
                  {metrics.hr.manHours} {t('Hrs')}
                  <span className="text-sm font-medium text-indigo-500 ml-1.5">({formatCurrency ? formatCurrency(metrics.hr.laborCost) : `${formatCurrency(metrics.hr.laborCost)}`})</span>
                </span>
              </div>

              <div className="p-4 md:p-5 bg-white dark:bg-neutral-900 rounded-xl border border-neutral-100 dark:border-neutral-800 space-y-2 md:col-span-2 lg:col-span-3">
                <span className="text-sm font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-1.5 truncate">
                  <Building2 className="w-5 h-5 text-sky-500" /> {t('7. 팀 협업 & 전자결재 (Collaboration)')}
                </span>
                <span className="font-bold text-gray-900 dark:text-white text-lg md:text-xl block truncate">
                  {t('진행 Task')}: {metrics.collaboration.activeTasks}{t('건')}
                  <span className="text-sm font-medium text-neutral-500 dark:text-neutral-400 ml-2">({t('전자결재 대기')}: {metrics.collaboration.pendingApprovals}{t('건')})</span>
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
