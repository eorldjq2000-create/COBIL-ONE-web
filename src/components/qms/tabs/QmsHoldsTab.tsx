"use client";

import React from "react";
import { Lock, Unlock } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

export interface QmsHoldItem {
  id?: string;
  hold_id?: string;
  hold_number?: string;
  lot_id?: string;
  lot_number?: string;
  hold_qty?: number;
  reason?: string;
  ncr_id?: string | null;
  status?: string;
  released_at?: string | null;
  row_version?: number | string;
  created_at?: string;
  item?: {
    itemName?: string;
    canonicalCode?: string;
  };
  lot?: {
    lotNumber?: string;
    canonicalLotId?: string;
  };
  affected_qty?: number;
  defect_description?: string;
  ncr_number?: string;
}

interface QmsHoldsTabProps {
  holds?: QmsHoldItem[];
  ncrs?: any[];
  onReleaseHold: (lotId: string, holdId: string, rowVersion: number | string | undefined) => void;
  loadError?: boolean | 'forbidden' | 'unsubscribed';
}

export function QmsHoldsTab({ holds, ncrs, onReleaseHold, loadError }: QmsHoldsTabProps) {
  const { t } = useLanguage();

  const displayHolds: QmsHoldItem[] =
    holds !== undefined
      ? holds
      : (ncrs || []).filter((n) => n.status !== "CLOSED" && n.stage !== "CLOSED");

  return (
    <div className="bg-white dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 rounded-xl overflow-hidden shadow-sm">
      <div className="p-4 bg-rose-50/50 dark:bg-rose-950/20 border-b border-neutral-200 dark:border-neutral-700 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Lock className="w-4 h-4 text-rose-600" />
          <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200">
            {t("원자적 트랜잭션 LOT 보류 & 격리 현황")}
          </span>
        </div>
        <span className="text-[11px] text-neutral-400">
          {t("격리 상태인 LOT는 WMS 출고 피킹 시 시스템적으로 원천 차단됩니다.")}
        </span>
      </div>
      <div className="overflow-x-auto"><table className="w-full text-left text-xs">
        <thead className="bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300">
          <tr>
            <th className="p-3">{t("LOT 식별자")}</th>
            <th className="p-3">{t("연계 품목")}</th>
            <th className="p-3">{t("보류 수량 (EA)")}</th>
            <th className="p-3">{t("품질 상태")}</th>
            <th className="p-3">{t("보류 사유")}</th>
            <th className="p-3 text-right">{t("격리 해제")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
          {loadError ? (
            <tr>
              <td colSpan={6} className="p-8 text-center text-rose-500 dark:text-rose-400 font-medium">
                {loadError === 'forbidden'
                  ? t("품질 권한이 있어야 보류 목록을 볼 수 있습니다")
                  : loadError === 'unsubscribed'
                  ? t("품질 모듈 구독이 필요합니다. 관리자에게 문의하세요.")
                  : t("보류 목록을 불러오지 못했습니다. 잠시 후 다시 시도하세요.")}
              </td>
            </tr>
          ) : displayHolds.length === 0 ? (
            <tr>
              <td colSpan={6} className="p-8 text-center text-neutral-400">
                {t("현재 품질 보류/격리된 LOT가 없습니다. 전 공정 정상 가동 중.")}
              </td>
            </tr>
          ) : (
            displayHolds.map((h, idx) => {
              const lotId =
                h.lot_id ||
                h.lot?.canonicalLotId ||
                h.lot?.lotNumber ||
                h.lot_number ||
                "LOT-DEFAULT";
              const holdId = h.hold_id || h.id || `hold-${idx}`;
              const holdNumber = h.hold_number || h.id || h.ncr_number || "-";
              const qty = Number(h.hold_qty ?? h.affected_qty ?? 1);
              const reasonText = h.reason || h.defect_description || t("품질 이상 감지");
              const isHeld = h.status ? h.status !== "RELEASED" : !h.released_at;

              return (
                <tr
                  key={holdId || `${lotId}-${idx}`}
                  className="hover:bg-neutral-50 dark:hover:bg-neutral-700/40 transition"
                >
                  <td className="p-3 font-mono font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5" />
                    {lotId}
                  </td>
                  <td className="p-3">
                    <div className="font-semibold">{holdNumber}</div>
                    {h.ncr_id && (
                      <div className="text-[10px] text-neutral-400 font-mono">
                        NCR: {h.ncr_id}
                      </div>
                    )}
                    {h.item?.itemName && (
                      <div className="text-[11px] text-neutral-500">{h.item.itemName}</div>
                    )}
                  </td>
                  <td className="p-3 font-mono font-bold text-rose-500">
                    {qty} EA
                  </td>
                  <td className="p-3">
                    <span
                      className={`px-2 py-0.5 text-[10px] font-bold rounded ${
                        isHeld
                          ? "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
                          : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                      }`}
                    >
                      {isHeld ? "HELD (격리)" : "RELEASED (해제)"}
                    </span>
                  </td>
                  <td className="p-3 text-neutral-600 dark:text-neutral-400 max-w-xs truncate">
                    {reasonText}
                  </td>
                  <td className="p-3 text-right">
                    <button
                      onClick={() => onReleaseHold(lotId, holdId, h.row_version)}
                      disabled={!isHeld}
                      className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-300 rounded text-xs font-bold transition inline-flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <Unlock className="w-3.5 h-3.5" />
                      {t("격리 해제")}
                    </button>
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table></div>
    </div>
  );
}
