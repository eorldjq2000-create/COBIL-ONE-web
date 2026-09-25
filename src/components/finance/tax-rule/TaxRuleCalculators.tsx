"use client";

import React, { useState } from 'react';
import { useFinanceFormulas } from "@/hooks/useFinanceFormulas";
import { Calculator, Receipt, Settings, FileText } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiFetch } from "@/lib/apiClient";

export default function TaxRuleCalculators() {
  const { calcDecliningBalance } = useFinanceFormulas();
  const { t, formatCurrency } = useLanguage();

  const [cost, setCost] = useState("10000000");
  const [salvage, setSalvage] = useState("1000");
  const [life, setLife] = useState("5");
  const [currentYear, setCurrentYear] = useState("1");
  const [prevBookValue, setPrevBookValue] = useState("10000000");
  const [depResult, setDepResult] = useState<string>("");
  const [isVerified, setIsVerified] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState<string>("");
  const [postResult, setPostResult] = useState<string>("");
  const [unpaidTax, setUnpaidTax] = useState("5000000");
  const [delayDays, setDelayDays] = useState("30");
  const [penaltyResult, setPenaltyResult] = useState<string>("");
  const [relType, setRelType] = useState("Associate");
  const [classifyResult, setClassifyResult] = useState<string>("");
  const [loading, setLoading] = useState(false);

  const resetIdempotency = () => {
    setIdempotencyKey("");
    setIsVerified(false);
    setPostResult("");
  };

  const handleDepreciateDoubleCheck = async () => {
    setLoading(true);
    setDepResult(""); setPostResult(""); setIsVerified(false);
    setIdempotencyKey("");
    const clientCalc = calcDecliningBalance({
      cost: Number(cost), salvage: Number(salvage), life: Number(life),
      currentYear: Number(currentYear), bookValuePrev: Number(prevBookValue)
    });
    try {
      const res = await apiFetch("/api/finance", {
        method: "POST",
        body: JSON.stringify({
          action: "DEPRECIATE_DOUBLE_CHECK",
          payload: { cost: Number(cost), salvage: Number(salvage), life: Number(life), currentYear: Number(currentYear), bookValuePrev: Number(prevBookValue), clientCalculated: clientCalc, method: 'DECLINING_BALANCE' }
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setDepResult(`${t('fin.exp.verifySuccess')}: ${formatCurrency(data.verifiedAmount)}`);
        setIsVerified(true);
      } else {
        setIsVerified(false);
        setDepResult(`${t('fin.exp.verifyFail')}: ${data.error || "검증 오류"}`);
      }
    } catch (err: any) {
      setIsVerified(false);
      setDepResult(`${t('fin.exp.verifyFail')}: ${err?.message || "네트워크 오류"}`);
    } finally { setLoading(false); }
  };

  const handlePostDepreciation = async () => {
    setLoading(true);
    setPostResult("");
    const keyToUse = idempotencyKey || crypto.randomUUID();
    if (!idempotencyKey) setIdempotencyKey(keyToUse);
    try {
      const res = await apiFetch("/api/finance", {
        method: "POST",
        headers: { "Idempotency-Key": keyToUse },
        body: JSON.stringify({
          action: "DEPRECIATE_POST",
          payload: { cost: Number(cost), salvage: Number(salvage), life: Number(life), currentYear: Number(currentYear), bookValuePrev: Number(prevBookValue), method: 'DECLINING_BALANCE' }
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) setPostResult(`${t('fin.exp.postSuccess')}: ${data.journal_entry_id}`);
      else setPostResult(`${t('fin.exp.postFail')}: ${data.error || "전표 기안 오류"}`);
    } catch (err: any) {
      setPostResult(`${t('fin.exp.postFail')}: ${err?.message || "네트워크 오류"}`);
    } finally { setLoading(false); }
  };

  const handleCalculatePenalty = async () => {
    setLoading(true);
    setPenaltyResult("");
    try {
      const res = await apiFetch("/api/finance", {
        method: "POST",
        body: JSON.stringify({ action: "CALC_TAX_PENALTY", payload: { unpaidTax: Number(unpaidTax), delayDays: Number(delayDays) } })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) setPenaltyResult(`${t('fin.exp.penaltyTitle')}: ${formatCurrency(data.penaltyAmount)}`);
      else setPenaltyResult(`${t('fin.exp.calcFail')}: ${data.error || "연산 오류"}`);
    } catch (err: any) {
      setPenaltyResult(`${t('fin.exp.calcFail')}: ${err?.message || "네트워크 오류"}`);
    } finally { setLoading(false); }
  };

  const handleIfrsClassify = async () => {
    setLoading(true);
    setClassifyResult("");
    try {
      const res = await apiFetch("/api/finance", {
        method: "POST",
        body: JSON.stringify({ action: "PROCESS_IFRS18_CLASSIFY", payload: { relationType: relType } })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) setClassifyResult(`${t('fin.exp.ifrsTitle')}: ${data.assignedCategory}`);
      else setClassifyResult(`${t('fin.exp.classifyFail')}: ${data.error || "분류 오류"}`);
    } catch (err: any) {
      setClassifyResult(`${t('fin.exp.classifyFail')}: ${err?.message || "네트워크 오류"}`);
    } finally { setLoading(false); }
  };

  return (
    <div className="bg-white dark:bg-neutral-900 border border-indigo-200 dark:border-indigo-900/60 rounded-2xl p-6 shadow-md space-y-4">
      <h2 className="text-sm font-extrabold text-neutral-900 dark:text-white flex items-center gap-2">
        🛡️ {t('fin.exp.taxRuleTitle') || "2026 차세대 세무 가산세 룰 엔진"}
      </h2>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs font-bold">
        <div className="p-4 border border-neutral-200 dark:border-neutral-800 rounded-xl space-y-3 bg-neutral-50/50 dark:bg-neutral-950/50">
          <h3 className="font-extrabold text-neutral-900 dark:text-white flex items-center gap-1.5">
            <Calculator className="w-4 h-4 text-indigo-600" /> {t('fin.exp.depTitle') || "감가상각 정률법 5년"}
          </h3>
          <div className="grid grid-cols-2 gap-2 text-[10px]">
            <div><span className="text-neutral-400">{t('fin.exp.cost')}</span><input type="number" className="w-full border p-1 rounded bg-transparent mt-0.5" value={cost} onChange={e=>{setCost(e.target.value); resetIdempotency();}}/></div>
            <div><span className="text-neutral-400">{t('fin.exp.salvage')}</span><input type="number" className="w-full border p-1 rounded bg-transparent mt-0.5" value={salvage} onChange={e=>{setSalvage(e.target.value); resetIdempotency();}}/></div>
            <div><span className="text-neutral-400">{t('fin.exp.prevBook')}</span><input type="number" className="w-full border p-1 rounded bg-transparent mt-0.5" value={prevBookValue} onChange={e=>{setPrevBookValue(e.target.value); resetIdempotency();}}/></div>
            <div><span className="text-neutral-400">{t('fin.exp.currentYear')}</span><input type="number" className="w-full border p-1 rounded bg-transparent mt-0.5" value={currentYear} onChange={e=>{setCurrentYear(e.target.value); resetIdempotency();}}/></div>
          </div>
          <button onClick={handleDepreciateDoubleCheck} disabled={loading} className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold shadow transition">{t('fin.exp.btnDep') || "감가상각 연산 테스트"}</button>
          {depResult && <p className="text-[11px] text-indigo-600 dark:text-indigo-400 font-bold leading-relaxed">{depResult}</p>}
          {isVerified && (
            <button onClick={handlePostDepreciation} disabled={loading} className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold shadow transition flex items-center justify-center gap-1.5 mt-2">
              <FileText className="w-3.5 h-3.5" />{t('fin.exp.btnDepDraft') || "감가상각 전표 기안"}
            </button>
          )}
          {postResult && <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold leading-relaxed">{postResult}</p>}
        </div>

        <div className="p-4 border border-neutral-200 dark:border-neutral-800 rounded-xl space-y-3 bg-neutral-50/50 dark:bg-neutral-950/50">
          <h3 className="font-extrabold text-neutral-900 dark:text-white flex items-center gap-1.5">
            <Receipt className="w-4 h-4 text-indigo-600" /> {t('fin.exp.penaltyTitle') || "지연 가산세 연산"}
          </h3>
          <div className="space-y-2 text-[10px]">
            <div><span className="text-neutral-400">{t('fin.exp.unpaid')}</span><input type="number" className="w-full border p-1.5 rounded bg-transparent mt-0.5" value={unpaidTax} onChange={e=>setUnpaidTax(e.target.value)}/></div>
            <div><span className="text-neutral-400">{t('fin.exp.delayDays')}</span><input type="number" className="w-full border p-1.5 rounded bg-transparent mt-0.5" value={delayDays} onChange={e=>setDelayDays(e.target.value)}/></div>
          </div>
          <button onClick={handleCalculatePenalty} disabled={loading} className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold shadow transition">{t('fin.exp.btnPenalty') || "가산세 한도 확인"}</button>
          {penaltyResult && <p className="text-[11px] text-indigo-600 dark:text-indigo-400 font-bold leading-relaxed">{penaltyResult}</p>}
        </div>

        <div className="p-4 border border-neutral-200 dark:border-neutral-800 rounded-xl space-y-3 bg-neutral-50/50 dark:bg-neutral-950/50">
          <h3 className="font-extrabold text-neutral-900 dark:text-white flex items-center gap-1.5">
            <Settings className="w-4 h-4 text-indigo-600" /> {t('fin.exp.ifrsTitle') || "IFRS 18 연동 계정"}
          </h3>
          <div className="space-y-2 text-[10px]">
            <span className="text-neutral-400">{t('fin.exp.relType')}</span>
            <select className="w-full border p-1.5 rounded bg-transparent text-neutral-900 dark:text-white mt-0.5" value={relType} onChange={e=>setRelType(e.target.value)}>
              <option value="Associate">{t('fin.exp.associate')}</option>
              <option value="Joint_Venture">{t('fin.exp.joint')}</option>
              <option value="Subsidiary">{t('fin.exp.subsidiary')}</option>
            </select>
          </div>
          <button onClick={handleIfrsClassify} disabled={loading} className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold shadow transition">{t('fin.exp.btnIfrs') || "투자 손익 분류"}</button>
          {classifyResult && <p className="text-[11px] text-indigo-600 dark:text-indigo-400 font-bold leading-relaxed">{classifyResult}</p>}
        </div>
      </div>
    </div>
  );
}
