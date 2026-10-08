"use client";

import React, { useState, useRef } from "react";
import { useInventoryAudit } from "@/hooks/useInventoryAudit";
import { ArrowLeft, CheckSquare, AlertCircle, ArrowUpRight, ArrowDownRight, UserCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/contexts/LanguageContext";
import { useApiClient } from "@/lib/apiClient";
import { toast } from "sonner";
import { needsHoldInput, validateHold, holdWarning } from "./inventoryAuditHold.logic";
import { resolveScanAuditItem } from "./auditScan.logic";

export default function InventoryAuditContent() {
  const { t, formatCurrency } = useLanguage();
  const router = useRouter(), apiFetch = useApiClient();
  const { auditInputs, drafts, loading, handleQtyChange, handleHoldQtyChange, handleAuditSubmit, handleCfoApprove } = useInventoryAudit();

  const [barcodeInput, setBarcodeInput] = useState(""), [scannedCounts, setScannedCounts] = useState<Record<string, number>>({});
  const inputRef = useRef<HTMLInputElement>(null), isSubmittingRef = useRef(false);

  const handleScanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;
    const rawCode = barcodeInput.trim();
    if (!rawCode) return;
    isSubmittingRef.current = true;
    try {
      const res = await resolveScanAuditItem(rawCode, auditInputs, scannedCounts, apiFetch);
      if (res.status === "FOUND" && res.targetId && res.qty !== undefined && res.nextScanned) {
        setScannedCounts(res.nextScanned);
        handleQtyChange(res.targetId, res.qty);
        toast.success(`${res.itemName} ${res.qty}`);
      } else {
        toast.error(t('inventory.audit.scan_not_found') || '이 실사 목록에 없는 품목입니다');
      }
      setBarcodeInput("");
    } finally {
      isSubmittingRef.current = false;
      inputRef.current?.focus();
    }
  };

  return (
    <div className="p-8 max-w-5xl mx-auto space-y-6 text-slate-800 dark:text-white">
      <div className="flex items-center space-x-3">
        <button onClick={() => router.back()} className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full">
          <ArrowLeft className="w-5 h-5 text-slate-600 dark:text-slate-400" />
        </button>
        <h2 className="text-2xl font-bold">{t('실물 재고 실사 및 조정 전표')}</h2>
      </div>

      {loading ? (
        <div className="text-center py-12 text-slate-400">{t('자재 현황을 불러오는 중입니다...')}</div>
      ) : (
        <div className="space-y-8">
          <div className="bg-white dark:bg-slate-900 rounded-[24px] border border-slate-100 dark:border-slate-800 p-6 shadow-sm space-y-6">
            <div className="flex justify-between items-center">
              <div className="flex items-center space-x-2 text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/20 border border-amber-100/30 px-3 py-2 rounded-xl">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{t('오차액 손실이 50만 원 이상일 시 CFO의 2차 다단계 승인을 획득해야만 실재고에 최종 반영됩니다.')}</span>
              </div>
              <button onClick={handleAuditSubmit} className="flex items-center space-x-1.5 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-sm shadow-md shadow-indigo-600/10 transition-colors">
                <CheckSquare className="w-4 h-4" /><span>{t('실사 전표 상신')}</span>
              </button>
            </div>

            <form onSubmit={handleScanSubmit} className="relative">
              <input
                ref={inputRef}
                autoFocus
                type="text"
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                placeholder={t('inventory.audit.scan_placeholder') || '바코드를 스캔하거나 품목 코드를 입력 후 Enter'}
                className="w-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 rounded-xl px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
              />
            </form>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-sm text-slate-600 dark:text-slate-300">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-400 dark:text-slate-500 font-semibold">
                    <th className="py-3 px-2">{t('자재 품목명')}</th>
                    <th className="py-3 px-2 w-40">{t('전산 재고 수량')}</th>
                    <th className="py-3 px-2 w-56">{t('실물 계수 수량')}</th>
                    <th className="py-3 px-2 w-40 text-right">{t('조정 차이량')}</th>
                  </tr>
                </thead>
                <tbody>
                  {auditInputs.map((input) => {
                    const diff = input.physical_qty - input.system_qty;
                    const hasHold = needsHoldInput({ qc_hold_qty: input.qc_hold_qty });
                    const holdVal = input.hold_qty_counted ?? 0, normalQty = input.physical_qty - holdVal;
                    const isValid = !hasHold || validateHold(input.physical_qty, input.hold_qty_counted);
                    const warnKey = holdWarning({ qc_hold_qty: input.qc_hold_qty }, input.physical_qty, input.hold_qty_counted);

                    return (
                      <tr key={input.item_id} className="border-b border-slate-50 dark:border-slate-800/40 hover:bg-slate-50/50 dark:hover:bg-slate-800/20 transition-colors">
                        <td className="py-4 px-2 font-semibold text-slate-700 dark:text-slate-200">{input.item_name}</td>
                        <td className="py-4 px-2 font-mono font-bold">{input.system_qty}{t('개')}</td>
                        <td className="py-4 px-2">
                          <div className="flex items-center space-x-2">
                            <input
                              type="number"
                              min={0}
                              value={input.physical_qty}
                              onChange={(e) => handleQtyChange(input.item_id, Number(e.target.value))}
                              className="w-32 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-lg px-2.5 py-1 text-sm font-mono"
                            />
                            {scannedCounts[input.item_id] ? (
                              <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 font-medium whitespace-nowrap">
                                {t('inventory.audit.scanned') || '스캔'} {scannedCounts[input.item_id]}
                              </span>
                            ) : null}
                          </div>
                          {hasHold && (
                            <div className="mt-2 space-y-1">
                              <div className="flex items-center space-x-1.5 text-xs">
                                <span className="text-slate-400 font-medium">{t('보류분')}:</span>
                                <input type="number" min={0} value={holdVal} onChange={(e) => handleHoldQtyChange(input.item_id, Number(e.target.value))} className="w-20 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded px-1.5 py-0.5 text-xs font-mono" />
                                <span className="text-slate-400">{t('개')}</span>
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400">
                                <span>{t('정상분')}: </span><span className="font-mono font-bold">{normalQty}{t('개')}</span>
                              </div>
                              {!isValid && <div className="text-xs text-rose-500 font-medium">{t('보류분 수량이 유효하지 않습니다.')}</div>}
                              {warnKey && <div className="text-xs text-amber-500 font-medium">{t('보류량이 실사 수량으로 줄어듭니다')}</div>}
                            </div>
                          )}
                        </td>
                        <td className="py-4 px-2 text-right">
                          {diff === 0 ? <span className="text-slate-400 font-mono">-</span> : diff > 0 ? (
                            <span className="text-emerald-500 font-bold font-mono flex items-center justify-end space-x-0.5">
                              <ArrowUpRight className="w-4 h-4" /><span>+{diff}{t('개 (잉여)')}</span>
                            </span>
                          ) : (
                            <span className="text-rose-500 font-bold font-mono flex items-center justify-end space-x-0.5">
                              <ArrowDownRight className="w-4 h-4" /><span>{diff}{t('개 (감모)')}</span>
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-[24px] border border-slate-100 dark:border-slate-800 p-6 shadow-sm space-y-4">
            <h3 className="text-lg font-bold flex items-center space-x-2">
              <UserCheck className="w-5 h-5 text-indigo-500" />
              <span>{t('CFO 결재 대기 실사 목록 (50만 원 이상 고액 오차 건)')}</span>
            </h3>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {drafts.map((draft) => (
                <div key={draft.id} className="p-4 bg-slate-50 dark:bg-slate-800/30 border border-slate-100 dark:border-slate-800/50 rounded-2xl space-y-3">
                  <div className="flex justify-between items-center text-xs">
                    <span className="font-mono text-slate-400">ID: {draft.id.slice(0, 8).toUpperCase()}</span>
                    <span className="text-slate-400">{new Date(draft.audit_date).toLocaleDateString(undefined, { timeZone: 'Asia/Seoul' })}</span>
                  </div>
                  <div>
                    <span className="text-xs text-slate-400">{t('오차 총 손실액')}</span>
                    <div className="text-lg font-black text-rose-500 font-mono">{formatCurrency(draft.total_loss)}</div>
                  </div>
                  <div className="text-xs space-y-1">
                    {draft.items.map((it, idx) => (
                      <div key={idx} className="flex justify-between text-slate-500">
                        <span>{it.item_name}</span>
                        <span>{it.system_qty}{t('개 ➡️')}{it.physical_qty}{t('개 (')}{it.physical_qty - it.system_qty}{t('개)')}</span>
                      </div>
                    ))}
                  </div>
                  <button onClick={() => handleCfoApprove(draft.id)} className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-colors shadow-sm">
                    {t('CFO 2차 승인 (2차인증 가상 인증)')}
                  </button>
                </div>
              ))}

              {drafts.length === 0 && (
                <div className="col-span-2 text-center py-8 text-xs text-slate-400">
                  {t('현재 CFO 승인 대기 중인 고액 오차 실사 전표가 존재하지 않습니다.')}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
