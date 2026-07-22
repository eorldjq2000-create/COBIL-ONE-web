"use client";

import React, { useState, useRef } from "react";
import { FileText, Lock, ToggleLeft, ToggleRight, Sparkles, Calendar, Download } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from "sonner";
import { doc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";

interface AiReportTabProps {
  appUser: any;
}

interface Report {
  id: string;
  date: string;
  sales: string;
  topExpense: string;
  pendingApprovals: string;
  tokensDeducted: number;
}

export default function AiReportTab({ appUser }: AiReportTabProps) {
  const { t } = useLanguage();
  const [isAutoReportEnabled, setIsAutoReportEnabled] = useState(true);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const isMaster = appUser?.role === "master";

  const reports: Report[] = [
    {
      id: "rep-20260722",
      date: "2026-07-22 (수) 아침 08:00 정기 브리핑",
      sales: "₩124,500,000 (전주 대비 +14.2%)",
      topExpense: "B자재 구매 (₩32,000,000)",
      pendingApprovals: "3건 (결재 대기 중)",
      tokensDeducted: 10
    },
    {
      id: "rep-20260721",
      date: "2026-07-21 (화) 아침 08:00 정기 브리핑",
      sales: "₩98,200,000 (전주 대비 +8.1%)",
      topExpense: "스마트 SCM 물류 운송비 (₩12,500,000)",
      pendingApprovals: "1건 (결재 완료)",
      tokensDeducted: 10
    }
  ];

  const handleToggleAutoReport = async () => {
    const nextState = !isAutoReportEnabled;
    setIsAutoReportEnabled(nextState);
    if (appUser?.company_code) {
      try {
        await updateDoc(doc(db, "Companies", appUser.company_code), {
          auto_ai_report_enabled: nextState
        });
        toast.success(nextState ? t('매일 아침 8시 AI 정기 브리핑이 활성화되었습니다. (1회당 10 토큰 차감)') : t('정기 브리핑 비활성화 완료'));
      } catch (err) {
        console.error(err);
      }
    }
  };

  // PDF 다운로드: 브라우저 내장 Print API를 사용하여 해당 리포트만 새 창에서 PDF 저장
  const handleDownloadPdf = (rep: Report) => {
    setDownloadingId(rep.id);
    const companyName = appUser?.company_name || "코빌원";

    const htmlContent = `
<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <title>경영진 브리핑 리포트 – ${rep.date}</title>
  <style>
    @page { size: A4; margin: 20mm 15mm; }
    * { box-sizing: border-box; font-family: 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif; }
    body { color: #1a1a2e; background: #fff; padding: 0; margin: 0; }
    .header { background: linear-gradient(135deg, #7c3aed, #4f46e5); color: #fff; padding: 28px 32px; border-radius: 12px; margin-bottom: 24px; }
    .header h1 { margin: 0 0 4px; font-size: 20px; font-weight: 900; }
    .header p { margin: 0; font-size: 12px; opacity: 0.8; }
    .badge { display: inline-block; background: rgba(255,255,255,0.2); border-radius: 6px; padding: 3px 10px; font-size: 11px; font-weight: 700; margin-top: 10px; }
    .meta { display: flex; align-items: center; justify-content: space-between; margin-bottom: 20px; font-size: 12px; color: #6b7280; border-bottom: 1px solid #e5e7eb; padding-bottom: 12px; }
    .meta strong { color: #1a1a2e; }
    .grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 16px; margin-bottom: 24px; }
    .card { background: #f8f4ff; border: 1px solid #e9d5ff; border-radius: 10px; padding: 16px; }
    .card label { display: block; font-size: 10px; font-weight: 700; color: #7c3aed; margin-bottom: 6px; text-transform: uppercase; letter-spacing: 0.5px; }
    .card span { font-size: 14px; font-weight: 800; color: #1a1a2e; }
    .footer { margin-top: 40px; border-top: 1px solid #e5e7eb; padding-top: 14px; display: flex; justify-content: space-between; font-size: 10px; color: #9ca3af; }
    @media print {
      body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  </style>
</head>
<body>
  <div class="header">
    <h1>🤖 AI 경영진 정기 브리핑 리포트</h1>
    <p>${companyName} – COBIL-ONE ERP 자동 생성</p>
    <div class="badge">MASTER ONLY · AI Generated</div>
  </div>
  <div class="meta">
    <span>📅 <strong>${rep.date}</strong></span>
    <span>토큰 차감: <strong>-${rep.tokensDeducted} Tokens</strong></span>
  </div>
  <div class="grid">
    <div class="card">
      <label>당일 매출 합계</label>
      <span>${rep.sales}</span>
    </div>
    <div class="card">
      <label>최다 지출 항목</label>
      <span>${rep.topExpense}</span>
    </div>
    <div class="card">
      <label>결재 대기 현황</label>
      <span>${rep.pendingApprovals}</span>
    </div>
  </div>
  <div class="footer">
    <span>본 리포트는 COBIL-ONE ERP AI가 자동 생성한 기밀 문서입니다. 무단 배포를 금합니다.</span>
    <span>출력일: ${new Date().toLocaleDateString("ko-KR")}</span>
  </div>
</body>
</html>`;

    const printWindow = window.open("", "_blank", "width=800,height=700");
    if (!printWindow) {
      toast.error("팝업이 차단되었습니다. 브라우저 팝업 허용 후 다시 시도해 주세요.");
      setDownloadingId(null);
      return;
    }
    printWindow.document.write(htmlContent);
    printWindow.document.close();

    // 렌더링 완료 후 인쇄 대화상자 자동 실행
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

  return (
    <div className="p-6 bg-white dark:bg-neutral-900 rounded-2xl border border-purple-200 dark:border-purple-900/40 space-y-6 shadow-sm">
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
              {t('ERP 데이터를 AI가 매일 자동 집계하여 핵심 실적 및 지출 현황을 브리핑해 드립니다. (1회당 10 AI Tokens 차감)')}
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
              <span>{t('매일 08:00 자동 발송 ON (10 Tokens/회)')}</span>
            </>
          ) : (
            <>
              <ToggleLeft className="w-6 h-6 text-neutral-400" />
              <span>{t('자동 발송 OFF')}</span>
            </>
          )}
        </button>
      </div>

      <div className="space-y-4">
        {reports.map((rep) => (
          <div key={rep.id} className="p-4 bg-purple-50/40 dark:bg-purple-950/20 rounded-xl border border-purple-100 dark:border-purple-900/30 space-y-2 text-xs">
            <div className="flex items-center justify-between font-bold text-neutral-800 dark:text-neutral-200 border-b border-purple-100 dark:border-purple-900/20 pb-2">
              <span className="flex items-center gap-1.5 font-extrabold text-purple-900 dark:text-purple-300">
                <Calendar className="w-4 h-4 text-purple-600" />
                {rep.date}
              </span>
              <div className="flex items-center gap-3">
                <span className="text-[11px] font-mono text-purple-600 dark:text-purple-400">
                  -{rep.tokensDeducted} Tokens
                </span>
                {/* PDF 다운로드 버튼 */}
                <button
                  onClick={() => handleDownloadPdf(rep)}
                  disabled={downloadingId === rep.id}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-purple-600 hover:bg-purple-700 disabled:opacity-60 text-white rounded-lg text-[11px] font-bold transition-all shadow-sm"
                  title="PDF로 저장"
                >
                  <Download className="w-3.5 h-3.5" />
                  {downloadingId === rep.id ? "생성 중..." : "PDF 저장"}
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-neutral-600 dark:text-neutral-300 font-medium">
              <div>• <strong>{t('당일 매출 합계:')}</strong> {rep.sales}</div>
              <div>• <strong>{t('최다 지출 항목:')}</strong> {rep.topExpense}</div>
              <div>• <strong>{t('결재 대기 현황:')}</strong> {rep.pendingApprovals}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
