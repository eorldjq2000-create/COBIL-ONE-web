"use client";

import React, { useState, useEffect } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from "@/components/common/ModalPortal";

export interface TokenLotItem {
  id: string;
  kind: "PAID" | "BONUS";
  source: string;
  granted: number;
  remaining: number;
  status: string;
  purchased_on: string | null;
  expires_on: string | null;
  paid_won?: number;
  refund?: {
    eligible: boolean;
    rule?: string;
    quote_won?: number;
    reason?: string;
    request?: { status: string; quote_won: number; requested_at?: string };
  };
}

export interface TokenLotsData {
  migrated: boolean;
  contract_mode: "STANDARD" | "INVOICED";
  balance: number;
  totals: { paid: number; bonus: number };
  next_expiry: { date: string; tokens: number } | null;
  lots: TokenLotItem[];
}

export function fmt(n: number | undefined | null): string {
  if (n == null) return "0";
  return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export function sourceLabel(source: string, t: (s: string) => string): string {
  const map: Record<string, string> = {
    PURCHASE: t("구매"), ADMIN_GRANT: t("관리자 지급"), SIGNUP: t("가입 혜택"),
    MIGRATION: t("이관"), CONTRACT: t("계약 지급"), RESTORE: t("복원"),
  };
  return map[source] || source;
}

export function statusLabel(status: string, t: (s: string) => string): string {
  const map: Record<string, string> = {
    ACTIVE: t("사용 중"), DEPLETED: t("소진"), REFUND_PENDING: t("환불 대기"),
    REFUNDED: t("환불 완료"), EXPIRED: t("만료됨"),
  };
  return map[status] || status;
}

export function statusChipClass(status: string): string {
  if (status === "ACTIVE") return "text-emerald-700 dark:text-emerald-400";
  if (status === "REFUND_PENDING") return "text-amber-600 dark:text-amber-400";
  if (status === "EXPIRED" || status === "REFUNDED") return "text-rose-600 dark:text-rose-400";
  return "text-neutral-500";
}

export function RefundCell({ lot, t, cancellingLotId, onRequestClick, onCancelClick, fullWidth }: {
  lot: TokenLotItem; t: (s: string) => string; cancellingLotId: string | null;
  onRequestClick: () => void; onCancelClick: () => void; fullWidth?: boolean;
}) {
  const { refund } = lot;
  if (!refund) return <span className="text-neutral-300">—</span>;

  if (lot.status === "REFUND_PENDING" && refund.request?.status === "REQUESTED") {
    return (
      <div className="space-y-1">
        <p className="text-xs text-amber-600 dark:text-amber-400">
          {t("대기 중")} {fmt(refund.request.quote_won)}{t("원")}
        </p>
        <button
          onClick={onCancelClick}
          disabled={cancellingLotId === lot.id}
          className={`text-xs underline text-neutral-500 hover:text-neutral-700 disabled:opacity-50 ${fullWidth ? "w-full py-1.5 text-center border border-neutral-200 rounded-lg" : ""}`}
        >
          {cancellingLotId === lot.id ? "..." : t("요청 취소")}
        </button>
      </div>
    );
  }

  if (!refund.eligible) {
    const reasonMap: Record<string, string> = {
      NOT_REFUNDABLE_BONUS: t("환불 불가"), NO_PAYMENT: t("고객센터 문의"),
      CONTRACT_TERMS: t("계약서에 따름"),
    };
    return <span className="text-xs text-neutral-400">{reasonMap[refund.reason || ""] || "—"}</span>;
  }

  const label = refund.rule === "FULL_7D"
    ? `${t("전액")} ${fmt(refund.quote_won)}${t("원")}(${t("구매 7일 이내·미사용")})`
    : `${fmt(refund.quote_won)}${t("원")}(${t("남은 토큰의 90%")})`;

  return (
    <button
      onClick={onRequestClick}
      className={`text-xs text-emerald-700 dark:text-emerald-400 underline hover:no-underline ${fullWidth ? "w-full py-2 text-center bg-emerald-50 dark:bg-emerald-900/20 rounded-lg" : ""}`}
    >
      {t("환불 요청")} {label}
    </button>
  );
}

export default function AiTokenRefundModal({ lot, onClose, onSuccess }: {
  lot: TokenLotItem; onClose: () => void; onSuccess: () => void;
}) {
  const { t } = useLanguage();
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [idemKey] = useState(() => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `ref_${Date.now()}`));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !submitting) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [submitting, onClose]);

  const handleSubmit = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/ai/tokens/refund-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lot_id: lot.id, idempotency_key: idemKey }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 409 && data.error === "CONTRACT_TERMS") {
          setErrorMsg(t("기업계약 고객은 계약서에 따릅니다"));
        } else if (res.status === 403) {
          setErrorMsg(t("대표만 요청할 수 있습니다"));
        } else {
          setErrorMsg(data.error || t("환불 요청에 실패했습니다"));
        }
        return;
      }
      onSuccess();
    } catch {
      setErrorMsg(t("환불 요청에 실패했습니다"));
    } finally {
      setSubmitting(false);
    }
  };

  const quoteWon = lot.refund?.quote_won ?? 0;
  const quoteRule = lot.refund?.rule === "FULL_7D" ? t("구매 7일 이내·미사용") : t("남은 토큰의 90%");

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="w-full max-w-md bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-xl p-6 space-y-4">
        <h3 className="text-lg font-bold text-neutral-900 dark:text-white">{t("유료 토큰 환불 요청")}</h3>
        <div className="bg-neutral-50 dark:bg-neutral-800/60 rounded-xl p-3 text-sm space-y-1">
          <p className="text-neutral-600 dark:text-neutral-400">
            {lot.purchased_on} {t("구매")} · <span className="font-mono">{fmt(lot.granted)}</span> {t("토큰 중")}{" "}
            <span className="font-mono font-semibold text-neutral-900 dark:text-white">{fmt(lot.remaining)}</span> {t("남음")}
          </p>
          <p className="font-medium text-emerald-700 dark:text-emerald-400">
            {t("예상 환불액")}{" "}
            <span className="font-mono font-bold text-base">{fmt(quoteWon)}</span>{t("원")}{" "}
            <span className="text-xs text-neutral-500 font-normal">({quoteRule})</span>
          </p>
        </div>
        <ul className="text-xs text-neutral-500 dark:text-neutral-400 space-y-1 list-disc list-inside">
          <li>{t("관리자 확인 후 결제 수단으로 부분취소됩니다.")}</li>
          <li>{t("요청 중에는 이 묶음의 토큰을 쓸 수 없습니다.")}</li>
          <li>{t("처리 전에는 언제든 취소할 수 있습니다.")}</li>
        </ul>
        {errorMsg && <p className="text-xs text-rose-600 dark:text-rose-400">{errorMsg}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <button onClick={onClose} disabled={submitting} className="px-4 py-2 text-sm text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl">
            {t("닫기")}
          </button>
          <button onClick={handleSubmit} disabled={submitting} aria-busy={submitting} className="px-4 py-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-xl">
            {submitting ? "..." : t("환불 요청")}
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
