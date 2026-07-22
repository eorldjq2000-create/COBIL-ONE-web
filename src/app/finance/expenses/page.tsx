"use client";

import React, { Suspense, useState } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import ExpenseCalendarTab from "@/components/finance/ExpenseCalendarTab";
import { useFinanceFormulas } from "@/hooks/useFinanceFormulas";
import { Landmark, Receipt, Calculator, Settings } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

function ExpensesContent() {
  const { calcDecliningBalance } = useFinanceFormulas();
  const { t } = useLanguage();

  // 감가상각 대사 폼 상태
  const [cost, setCost] = useState("10000000");
  const [salvage, setSalvage] = useState("1000");
  const [life, setLife] = useState("5");
  const [currentYear, setCurrentYear] = useState("1");
  const [prevBookValue, setPrevBookValue] = useState("10000000");
  const [depResult, setDepResult] = useState<string>("");

  // 가산세 폼 상태
  const [unpaidTax, setUnpaidTax] = useState("5000000");
  const [delayDays, setDelayDays] = useState("30");
  const [penaltyResult, setPenaltyResult] = useState<string>("");

  // IFRS 18 분류 상태
  const [relType, setRelType] = useState("Associate");
  const [classifyResult, setClassifyResult] = useState<string>("");

  const [loading, setLoading] = useState(false);

  // 1. 감가상각 이중 대사 검증 실행
  const handleDepreciateDoubleCheck = async () => {
    setLoading(true);
    setDepResult("");
    try {
      // 프런트엔드 연산 선 실행
      const clientCalc = calcDecliningBalance({
        cost: Number(cost),
        salvage: Number(salvage),
        life: Number(life),
        currentYear: Number(currentYear),
        bookValuePrev: Number(prevBookValue)
      });

      // BFF 프록시를 경유해 백엔드 이중 대사 수행
      const res = await fetch("/api/proxy/finance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "DEPRECIATE_DOUBLE_CHECK",
          payload: {
            cost: Number(cost),
            salvage: Number(salvage),
            life: Number(life),
            currentYear: Number(currentYear),
            bookValuePrev: Number(prevBookValue),
            clientCalculated: clientCalc
          }
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "대사 검증에 실패했습니다.");

      setDepResult(`대사 검증 성공: 백엔드 검증 금액 ${data.verifiedAmount.toLocaleString()}원 (Outbox PENDING 적재 완료)`);
    } catch (e: any) {
      setDepResult("에러: " + e.message);
    } finally {
      setLoading(false);
    }
  };

  // 2. 가산세 연산 실행
  const handleCalculatePenalty = async () => {
    setLoading(true);
    setPenaltyResult("");
    try {
      const res = await fetch("/api/proxy/finance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CALC_TAX_PENALTY",
          payload: {
            unpaidTax: Number(unpaidTax),
            delayDays: Number(delayDays)
          }
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setPenaltyResult(`지연가산세: ${data.penaltyAmount.toLocaleString()}원 (최대 10% 한도 적용 여부: ${data.isMaxed ? "예" : "아니오"})`);
    } catch (e: any) {
      setPenaltyResult("에러: " + e.message);
    } finally {
      setLoading(false);
    }
  };

  // 3. IFRS 18 투자분류 실행
  const handleIfrsClassify = async () => {
    setLoading(true);
    setClassifyResult("");
    try {
      const res = await fetch("/api/proxy/finance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "PROCESS_IFRS18_CLASSIFY",
          payload: {
            relationType: relType,
            transactionData: {
              description: `${relType} 지분 손익 회계 인식`,
              amount: 15000000,
              is_financing_activity: false
            }
          }
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setClassifyResult(`분류 결과: IFRS 18 기준에 의해 '${data.assignedCategory}' 범주로 격리 분류 완료`);
    } catch (e: any) {
      setClassifyResult("에러: " + e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-4 md:p-6 w-full max-w-7xl mx-auto space-y-6">
      {/* 상단 헤더 */}
      <div className="sticky top-0 z-40 bg-white/80 dark:bg-neutral-900/80 backdrop-blur-md border border-gray-200 dark:border-neutral-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-indigo-50 dark:bg-indigo-900/30 rounded-lg text-indigo-650">
            <Landmark className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-gray-900 dark:text-white">{t('fin.exp.title')}</h1>
            <p className="text-xs text-gray-400 mt-0.5">{t('fin.exp.subtitle')}</p>
          </div>
        </div>
      </div>

      {/* 규제 준수 가산세 & 감가상각 룰 엔진 패널 */}
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-6 shadow-sm space-y-6">
        <div>
          <h2 className="text-sm font-extrabold text-gray-900 dark:text-white flex items-center gap-2">
            🛡️ {t('fin.exp.taxRuleTitle')}
          </h2>
          <p className="text-[11px] text-gray-400 mt-0.5">{t('fin.exp.taxRuleSubtitle')}</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* 감가상각 이중 대사 */}
          <div className="p-4 border border-gray-100 dark:border-neutral-800 rounded-lg space-y-3">
            <h3 className="text-xs font-bold text-gray-800 dark:text-neutral-250 flex items-center gap-1.5">
              <Calculator className="w-4 h-4 text-indigo-600" /> {t('fin.exp.depTitle')}
            </h3>
            
            <div className="grid grid-cols-2 gap-2 text-[10px]">
              <div>
                <span className="text-gray-400">{t('fin.exp.cost')}</span>
                <input type="number" className="w-full border p-1 rounded bg-transparent mt-0.5" value={cost} onChange={e=>setCost(e.target.value)}/>
              </div>
              <div>
                <span className="text-gray-400">{t('fin.exp.salvage')}</span>
                <input type="number" className="w-full border p-1 rounded bg-transparent mt-0.5" value={salvage} onChange={e=>setSalvage(e.target.value)}/>
              </div>
              <div>
                <span className="text-gray-400">{t('fin.exp.prevBook')}</span>
                <input type="number" className="w-full border p-1 rounded bg-transparent mt-0.5" value={prevBookValue} onChange={e=>setPrevBookValue(e.target.value)}/>
              </div>
              <div>
                <span className="text-gray-400">{t('fin.exp.currentYear')}</span>
                <input type="number" className="w-full border p-1 rounded bg-transparent mt-0.5" value={currentYear} onChange={e=>setCurrentYear(e.target.value)}/>
              </div>
            </div>

            <button onClick={handleDepreciateDoubleCheck} disabled={loading} className="w-full py-1.5 bg-indigo-600 text-white rounded text-[10px] font-bold">
              {t('fin.exp.btnDep')}
            </button>
            {depResult && <p className="text-[10px] text-indigo-600 dark:text-indigo-400 leading-relaxed font-semibold">{depResult}</p>}
          </div>

          {/* 원천징수 지연가산세 */}
          <div className="p-4 border border-gray-100 dark:border-neutral-800 rounded-lg space-y-3">
            <h3 className="text-xs font-bold text-gray-800 dark:text-neutral-250 flex items-center gap-1.5">
              <Receipt className="w-4 h-4 text-indigo-600" /> {t('fin.exp.penaltyTitle')}
            </h3>

            <div className="space-y-2 text-[10px]">
              <div>
                <span className="text-gray-400">{t('fin.exp.unpaid')}</span>
                <input type="number" className="w-full border p-1.5 rounded bg-transparent mt-0.5" value={unpaidTax} onChange={e=>setUnpaidTax(e.target.value)}/>
              </div>
              <div>
                <span className="text-gray-400">{t('fin.exp.delayDays')}</span>
                <input type="number" className="w-full border p-1.5 rounded bg-transparent mt-0.5" value={delayDays} onChange={e=>setDelayDays(e.target.value)}/>
              </div>
            </div>

            <button onClick={handleCalculatePenalty} disabled={loading} className="w-full py-1.5 bg-indigo-600 text-white rounded text-[10px] font-bold">
              {t('fin.exp.btnPenalty')}
            </button>
            {penaltyResult && <p className="text-[10px] text-indigo-600 dark:text-indigo-400 leading-relaxed font-semibold">{penaltyResult}</p>}
          </div>

          {/* IFRS 18 투자분류 격리 */}
          <div className="p-4 border border-gray-100 dark:border-neutral-800 rounded-lg space-y-3">
            <h3 className="text-xs font-bold text-gray-800 dark:text-neutral-250 flex items-center gap-1.5">
              <Settings className="w-4 h-4 text-indigo-600" /> {t('fin.exp.ifrsTitle')}
            </h3>

            <div className="space-y-2 text-[10px]">
              <span className="text-gray-400">{t('fin.exp.relType')}</span>
              <select className="w-full border p-1.5 rounded bg-transparent text-gray-900 dark:text-white mt-0.5" value={relType} onChange={e=>setRelType(e.target.value)}>
                <option value="Associate">{t('fin.exp.associate')}</option>
                <option value="Joint_Venture">{t('fin.exp.joint')}</option>
                <option value="Subsidiary">{t('fin.exp.subsidiary')}</option>
              </select>
            </div>

            <button onClick={handleIfrsClassify} disabled={loading} className="w-full py-1.5 bg-indigo-600 text-white rounded text-[10px] font-bold">
              {t('fin.exp.btnIfrs')}
            </button>
            {classifyResult && <p className="text-[10px] text-indigo-600 dark:text-indigo-400 leading-relaxed font-semibold">{classifyResult}</p>}
          </div>
        </div>
      </div>

      {/* 지출 캘린더 메인 컴포넌트 */}
      <ExpenseCalendarTab />
    </div>
  );
}

export default function ExpensesPage() {
    const { t } = useLanguage();
  return (
    <SubscriptionGuard moduleId="finance">
      <Suspense fallback={<div className="p-8 text-center text-gray-500">{t('로딩 중...')}</div>}>
        <ExpensesContent />
      </Suspense>
    </SubscriptionGuard>
  );
}
