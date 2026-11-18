"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import { v2AuthFetch } from "@/lib/v2/authFetch";

export interface IssueForm {
  buyer: { corp_num: string; corp_name: string; ceo_name: string; addr: string; email?: string };
  item_name: string;
  confirm_duplicate: boolean;
}

export interface ModifyForm {
  reason: number;
  input: Record<string, string | number | boolean>;
}

export type ActionResult = { ok: true; data: Record<string, unknown> } | { ok: false; code: string; detail?: Record<string, unknown> };

export function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `tax-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** 발행·수정·취소·새로고침 호출 — 결과는 서버 코드로만 판정하고 성공처럼 꾸미지 않는다 */
export function useTaxInvoiceActions() {
  const { t } = useLanguage();
  const [busyId, setBusyId] = useState<string | null>(null);

  const messageFor = (code: string): string => {
    switch (code) {
      case "PROVIDER_NOT_CONFIGURED": return t("자동 발행이 연결되지 않았습니다. 홈택스에서 직접 발행한 뒤 대장에 기록해 주세요.");
      case "PROVIDER_RESULT_UNKNOWN": return t("발행 결과를 아직 확인하지 못했습니다. 잠시 후 상태를 새로고침해 주세요.");
      case "PROVIDER_FAILED": return t("발행 서비스가 요청을 거부했습니다.");
      case "DUPLICATE_SUSPECTED": return t("같은 거래처·작성일·공급가액으로 발행한 세금계산서가 있습니다.");
      case "ISSUE_WINDOW_EXPIRED": return t("발행 기한(확정신고 기한)이 지나 발행할 수 없습니다.");
      case "WRITE_DATE_IN_FUTURE": return t("작성일이 오늘 이후입니다.");
      case "SUPPLIER_PROFILE_MISSING": return t("설정 > 회사 정보에서 상호·사업자번호·대표자·주소를 먼저 입력해 주세요.");
      case "SUPPLIER_BIZ_NO_INVALID": return t("회사 사업자등록번호가 올바르지 않습니다.");
      case "BUYER_BIZ_NO_INVALID": return t("공급받는자 사업자등록번호가 올바르지 않습니다.");
      case "ILLEGAL_STATE": return t("현재 상태에서는 할 수 없는 작업입니다.");
      case "CANCEL_AFTER_NTS": return t("국세청 전송이 끝난 세금계산서는 취소할 수 없습니다. 수정발행을 이용해 주세요.");
      case "REQUEST_IN_PROGRESS": return t("같은 요청을 처리 중입니다. 잠시 후 상태를 새로고침해 주세요.");
      case "RATE_LIMITED": return t("요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.");
      case "INVOICE_BUILD_FAILED": return t("세금계산서 내용을 만들 수 없습니다.");
      case "INVALID_INPUT": return t("입력값이 올바르지 않습니다.");
      default: return t("세금계산서 처리 중 오류가 발생했습니다.");
    }
  };

  const call = async (invoiceId: string, path: string, body: Record<string, unknown>, key?: string): Promise<ActionResult> => {
    setBusyId(invoiceId);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (key) headers["Idempotency-Key"] = key;
      const action = path === 'issue' ? 'ISSUE' : path === 'cancel' ? 'CANCEL' : path === 'refresh' || path === 'status' ? 'STATUS' : 'SAVE';
      const payload: Record<string, unknown> = {
        action,
        invoice_id: invoiceId,
        row_version: String(body.row_version || '1'),
        ...(action === 'ISSUE' ? { provider: 'POPBILL' } : {}),
        ...(action === 'CANCEL' ? { reason: String(body.memo || '취소') } : {}),
        ...body,
      };
      const res = await v2AuthFetch('/api/v2/finance/tax-invoices', { method: "POST", headers, body: JSON.stringify(payload) });
      const data = await res.json().catch(() => ({}));
      if (res.ok && (data?.success || data?.ok || data?.id)) return { ok: true, data };
      const code = typeof data?.code === "string" ? data.code : typeof data?.error === "string" ? data.error : "UNKNOWN";
      const providerText = typeof data?.detail?.provider_message === "string" ? ` (${data.detail.provider_message})` : "";
      if (code === "PROVIDER_RESULT_UNKNOWN") toast.warning(messageFor(code));
      else if (code !== "DUPLICATE_SUSPECTED") toast.error(messageFor(code) + providerText);
      return { ok: false, code, detail: data?.detail };
    } catch {
      toast.error(t("세금계산서 처리 중 오류가 발생했습니다."));
      return { ok: false, code: "NETWORK" };
    } finally {
      setBusyId(null);
    }
  };

  const issue = async (invoiceId: string, form: IssueForm, key: string) => {
    const r = await call(invoiceId, "issue", { ...form }, key);
    if (r.ok) toast.success(r.data.window === "LATE" ? t("발행되었습니다. 발행 기한이 지나 지연발행 가산세 대상일 수 있습니다.") : t("발행되었습니다. 국세청 전송 결과는 상태 새로고침으로 확인하세요."));
    return r;
  };

  const modify = async (invoiceId: string, form: ModifyForm, key: string) => {
    const r = await call(invoiceId, "modify", { reason: form.reason, input: form.input }, key);
    if (r.ok) toast.success(t("수정세금계산서가 발행되었습니다."));
    return r;
  };

  const cancel = async (invoiceId: string, memo: string, key: string) => {
    const r = await call(invoiceId, "cancel", { memo }, key);
    if (r.ok) toast.success(t("발행이 취소되었습니다."));
    return r;
  };

  const refresh = async (invoiceId: string) => {
    const r = await call(invoiceId, "refresh", {});
    if (r.ok) toast.success(r.data.changed ? t("상태가 갱신되었습니다.") : t("변경된 상태가 없습니다."));
    return r;
  };

  return { busyId, issue, modify, cancel, refresh, messageFor };
}
