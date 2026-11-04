"use client";

import React, { useEffect, useState, useCallback } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from "sonner";
import AiTokenRefundModal, {
  TokenLotItem, TokenLotsData, fmt, sourceLabel, statusLabel, statusChipClass, RefundCell,
} from "./AiTokenRefundModal";

export default function AiTokenLotsSection() {
  const { t } = useLanguage();
  const [data, setData] = useState<TokenLotsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalLot, setModalLot] = useState<TokenLotItem | null>(null);
  const [cancellingLotId, setCancellingLotId] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/tokens");
      if (!res.ok) throw new Error("fetch error");
      setData(await res.json());
    } catch {
      setError(t("토큰 현황을 불러오지 못했습니다"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleCancelRequest = async (lotId: string) => {
    setCancellingLotId(lotId);
    try {
      const res = await fetch(`/api/ai/tokens/refund-requests?lot_id=${encodeURIComponent(lotId)}`, { method: "DELETE" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        toast.error(body.error || t("요청 취소에 실패했습니다"));
        return;
      }
      await fetchData();
    } catch {
      toast.error(t("요청 취소에 실패했습니다"));
    } finally {
      setCancellingLotId(null);
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-6 space-y-3">
        <div className="h-5 bg-neutral-100 dark:bg-neutral-800 rounded animate-pulse w-40" />
        {[1, 2, 3].map((i) => <div key={i} className="h-10 bg-neutral-100 dark:bg-neutral-800 rounded animate-pulse" />)}
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-6 text-sm text-neutral-500">
        {error || t("토큰 현황을 불러오지 못했습니다")}{" "}
        <button onClick={fetchData} className="underline ml-1 text-neutral-700 dark:text-neutral-300">{t("다시 시도")}</button>
      </div>
    );
  }

  if (!data.migrated) {
    return (
      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-6 text-sm text-neutral-600 dark:text-neutral-400">
        {t("총")} <span className="font-mono font-bold text-neutral-900 dark:text-white">{fmt(data.balance)}</span>{" "}
        {t("토큰")} · {t("유료/보너스 구분은 곧 표시됩니다.")}
      </div>
    );
  }

  const isInvoiced = data.contract_mode === "INVOICED";

  return (
    <div className="rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-6 space-y-4">
      <div className="flex flex-col gap-1">
        <h3 className="font-semibold text-neutral-900 dark:text-white">{t("AI 토큰 보유 현황")}</h3>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          {t("총")} <span className="font-mono font-semibold text-neutral-900 dark:text-white">{fmt(data.totals.paid + data.totals.bonus)}</span> {t("토큰")} &nbsp;
          <span className="text-emerald-600 dark:text-emerald-400">{t("유료")} {fmt(data.totals.paid)}</span> &nbsp;·&nbsp;
          <span className="text-neutral-500">{t("보너스")} {fmt(data.totals.bonus)}</span>
        </p>
        {data.next_expiry && (
          <p role="status" className="text-sm text-amber-600 dark:text-amber-400">
            ⚠ {data.next_expiry.date}{t("에 보너스")} {fmt(data.next_expiry.tokens)} {t("토큰이 만료됩니다 (30일 이내)")}
          </p>
        )}
        {isInvoiced && <p className="text-sm text-neutral-500">{t("기업계약(세금계산서) 고객은 계약서의 이용·환불 조건을 따릅니다.")}</p>}
      </div>

      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-neutral-100 dark:border-neutral-800 text-neutral-500 text-left">
              <th scope="col" className="py-2 pr-4 font-medium">{t("종류")}</th>
              <th scope="col" className="py-2 pr-4 font-medium">{t("출처")}</th>
              <th scope="col" className="py-2 pr-4 font-medium">{t("받은 날")}</th>
              <th scope="col" className="py-2 pr-4 font-medium">{t("만료일")}</th>
              <th scope="col" className="py-2 pr-4 font-medium text-right">{t("남음 / 받은 양")}</th>
              <th scope="col" className="py-2 pr-4 font-medium">{t("상태")}</th>
              {!isInvoiced && <th scope="col" className="py-2 font-medium">{t("환불")}</th>}
            </tr>
          </thead>
          <tbody>
            {data.lots.map((lot) => (
              <tr key={lot.id} className="border-b border-neutral-50 dark:border-neutral-800/50 last:border-0">
                <td className="py-2 pr-4">
                  <span className={lot.kind === "PAID" ? "text-emerald-700 dark:text-emerald-400 font-medium" : "text-neutral-600 dark:text-neutral-400"}>
                    {lot.kind === "PAID" ? t("유료") : t("보너스")}
                  </span>
                </td>
                <td className="py-2 pr-4 text-neutral-600 dark:text-neutral-400">{sourceLabel(lot.source, t)}</td>
                <td className="py-2 pr-4 font-mono text-xs text-neutral-600 dark:text-neutral-400">{lot.purchased_on || "—"}</td>
                <td className="py-2 pr-4 font-mono text-xs text-neutral-600 dark:text-neutral-400">{lot.expires_on || t("계약서에 따름")}</td>
                <td className="py-2 pr-4 font-mono text-right text-neutral-900 dark:text-white">{fmt(lot.remaining)} / {fmt(lot.granted)}</td>
                <td className="py-2 pr-4">
                  <span className={statusChipClass(lot.status)}>{statusLabel(lot.status, t)}</span>
                  {lot.status === "REFUND_PENDING" && <p className="text-xs text-amber-600 dark:text-amber-400 mt-0.5">{t("처리 중에는 이 묶음의 토큰을 쓸 수 없습니다")}</p>}
                </td>
                {!isInvoiced && (
                  <td className="py-2">
                    <RefundCell lot={lot} t={t} cancellingLotId={cancellingLotId} onRequestClick={() => setModalLot(lot)} onCancelClick={() => handleCancelRequest(lot.id)} />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div role="list" className="md:hidden space-y-3">
        {data.lots.map((lot) => (
          <div key={lot.id} role="listitem" className="rounded-xl border border-neutral-100 dark:border-neutral-800 p-4 space-y-2">
            <div className="flex justify-between items-center">
              <span className={lot.kind === "PAID" ? "text-emerald-700 dark:text-emerald-400 font-medium text-sm" : "text-neutral-600 dark:text-neutral-400 text-sm"}>
                {lot.kind === "PAID" ? t("유료") : t("보너스")} · {sourceLabel(lot.source, t)}
              </span>
              <span className={`text-xs ${statusChipClass(lot.status)}`}>{statusLabel(lot.status, t)}</span>
            </div>
            <div className="font-mono text-xs text-neutral-500 space-y-0.5">
              <p>{lot.purchased_on} → {lot.expires_on || t("계약서에 따름")}</p>
              <p>{fmt(lot.remaining)} / {fmt(lot.granted)} {t("토큰")}</p>
            </div>
            {!isInvoiced && lot.refund && (
              <div className="w-full">
                <RefundCell lot={lot} t={t} cancellingLotId={cancellingLotId} onRequestClick={() => setModalLot(lot)} onCancelClick={() => handleCancelRequest(lot.id)} fullWidth />
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="text-xs text-neutral-400 space-y-0.5 pt-2 border-t border-neutral-100 dark:border-neutral-800">
        <p>{t("사용 순서: 보너스(만료가 빠른 것부터) → 유료(만료가 빠른 것부터)")}</p>
        <p>{t("유료 토큰: 구매일로부터 5년 · 구매 후 7일 이내 미사용 시 전액, 그 밖에는 남은 토큰 금액의 90% 환불")}</p>
        <p>
          {t("보너스 토큰: 받은 날로부터 1년 · 환불되지 않습니다")} &nbsp;
          <a href="/terms" target="_blank" className="underline">{t("이용약관 제10조")}</a> &nbsp;
          <a href="/refund-policy" target="_blank" className="underline">{t("환불정책 제6조")}</a>
        </p>
      </div>

      {modalLot && (
        <AiTokenRefundModal lot={modalLot} onClose={() => setModalLot(null)} onSuccess={() => { setModalLot(null); fetchData(); }} />
      )}
    </div>
  );
}
