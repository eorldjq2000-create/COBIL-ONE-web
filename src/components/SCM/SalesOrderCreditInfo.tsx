"use client";

import React, { useState, useEffect } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { RankWeight, type RankType } from "@/constants/rankWeight";
import { AlertTriangle, ShieldAlert, Loader2 } from "lucide-react";
import { useApiClient } from "@/lib/apiClient";

export interface CreditDetail {
  creditLimit: number; currentArBalance: number; totalOrderAmount: number; exceededAmount: number;
}

export interface CreditErrorState {
  code?: string; error?: string; detail?: CreditDetail;
}

interface SalesOrderCreditInfoProps {
  clientId: string; totalAmount: number; serverError?: CreditErrorState | null;
  onOverrideSubmit?: (reason: string) => void; submitting?: boolean;
}

interface CreditCheckData {
  allowed: boolean; creditLimit: number; currentArBalance: number; availableCredit: number | null;
}

export default function SalesOrderCreditInfo({
  clientId, totalAmount, serverError, onOverrideSubmit, submitting = false,
}: SalesOrderCreditInfoProps) {
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  const [creditData, setCreditData] = useState<CreditCheckData | null>(null);
  const [loading, setLoading] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");

  const isAuthorized =
    appUser?.role === "master" ||
    appUser?.role === "admin" ||
    (Boolean(appUser?.rank) && (RankWeight[appUser?.rank as RankType] ?? 0) >= 80);

  useEffect(() => {
    if (!clientId) {
      setCreditData(null);
      return;
    }

    let isMounted = true;
    setLoading(true);

    apiFetch("/api/sales/credit-check", {
      method: "POST",
      body: JSON.stringify({ client_id: clientId, order_amount: totalAmount }),
    })
      .then(async (res: Response) => {
        if (!res.ok) throw new Error("Credit check failed");
        return (await res.json()) as {
          result?: {
            allowed: boolean;
            creditLimit: number;
            currentArBalance: number;
            availableCredit: number | null;
          };
        };
      })
      .then(
        (data: {
          result?: {
            allowed: boolean;
            creditLimit: number;
            currentArBalance: number;
            availableCredit: number | null;
          };
        }) => {
          if (isMounted && data?.result) {
            setCreditData({
              allowed: data.result.allowed,
              creditLimit: Number(data.result.creditLimit || 0),
              currentArBalance: Number(data.result.currentArBalance || 0),
              availableCredit:
                data.result.availableCredit === null
                  ? null
                  : Number(data.result.availableCredit || 0),
            });
          }
        }
      )
      .catch((err: unknown) => {
        console.error("Credit check fetch error:", err);
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [clientId, apiFetch]);

  if (!clientId) return null;

  const hasLimit = creditData && creditData.creditLimit > 0;
  const isExceeded =
    hasLimit &&
    creditData.availableCredit !== null &&
    totalAmount > creditData.availableCredit;

  return (
    <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/60 dark:bg-neutral-800/30 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1 font-semibold text-neutral-600 dark:text-neutral-300">
          <span>{t("신용 한도")}</span>
          {loading && <Loader2 className="w-3.5 h-3.5 animate-spin text-neutral-400" />}
        </div>
        <div className="flex items-center gap-4">
          <div>
            <span className="text-neutral-400 mr-1">{t("신용 한도")}:</span>
            <span className="font-mono font-bold text-neutral-800 dark:text-neutral-200">
              {hasLimit ? formatCurrency(creditData.creditLimit) : t("한도 미설정")}
            </span>
          </div>
          <div>
            <span className="text-neutral-400 mr-1">{t("현재 미수")}:</span>
            <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
              {creditData ? formatCurrency(creditData.currentArBalance) : "-"}
            </span>
          </div>
          <div>
            <span className="text-neutral-400 mr-1">{t("수주 가능액")}:</span>
            <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
              {hasLimit && creditData.availableCredit !== null
                ? formatCurrency(creditData.availableCredit)
                : t("한도 미설정")}
            </span>
          </div>
        </div>
      </div>

      {isExceeded && !serverError && (
        <div className={[
          "flex items-center gap-2 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30",
          "border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs",
        ].join(" ")}>
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{t("수주 금액이 잔여 신용 한도를 초과했습니다.")}</span>
        </div>
      )}

      {serverError?.code === "CREDIT_LIMIT_EXCEEDED" && (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-xs space-y-2">
          <div className="flex items-start gap-2 text-red-800 dark:text-red-300 font-semibold">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{serverError.error}</span>
          </div>

          {isAuthorized ? (
            <div className="pt-2 border-t border-red-200 dark:border-red-800/50 space-y-2">
              <label className="block text-neutral-700 dark:text-neutral-300 font-medium">
                {t("한도 초과 승인 사유")}
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={200}
                  disabled={submitting}
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  placeholder={t("한도 초과 승인 사유 입력 (1~200자)")}
                  className="flex-1 p-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs"
                />
                <button
                  type="button"
                  disabled={submitting || overrideReason.trim().length === 0}
                  onClick={() => onOverrideSubmit?.(overrideReason.trim())}
                  className="px-3 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-bold rounded-lg text-xs shrink-0"
                >
                  {t("한도 초과 승인 후 등록")}
                </button>
              </div>
            </div>
          ) : (
            <p className="text-neutral-500 dark:text-neutral-400">
              {t("한도 초과 승인은 지점장(가중치 80) 이상 또는 관리자만 가능합니다.")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
