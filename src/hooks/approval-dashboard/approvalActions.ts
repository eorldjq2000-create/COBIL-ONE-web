import type { AppUser } from "@/contexts/AuthContext";
import { ApprovalStep } from "../usePurchaseOrders";
import { toast } from "sonner";
export interface ApprovalFormData {
  is_enterprise_auto?: boolean;
  amount?: string | number;
  title?: string;
  doc_type?: string;
  leave_type?: string;
  leave_hours?: number;
  start_date?: string;
  end_date?: string;
  reason?: string;
  content?: string;
  account_code?: string;
  idempotency_key?: string;
  attached_file_url?: string;
  requester_stamp_url?: string;
  date?: string;
  department_id?: string;
  budget_override_request?: boolean;
  t?: (key: string) => string;
  onCancelled?: () => void;
  [key: string]: unknown;
}
export async function createApprovalDocAction(
  formData: ApprovalFormData,
  approvalLine: ApprovalStep[],
  appUser: AppUser | null,
  tr?: (key: string) => string
): Promise<boolean> {
  if (!appUser?.company_code) return false;
  const t = tr || (typeof formData.t === 'function' ? (formData.t as (k: string) => string) : (k: string) => k);
  try {
    const baseData = {
      requester_uid: appUser.uid,
      requester_name: appUser.user_name || "기안자",
      branch: appUser.branch || "",
      status: "PENDING",
      approval_line: approvalLine,
      current_step_index: 0,
      pending_since: new Date().toISOString(),
      comments: []
    };
    let payload: Record<string, unknown> | null = null;

    if (formData.is_enterprise_auto) {
      const { buildApprovalLineByAmount } = await import('@/hooks/useWorkflowEngine');
      const amountNum = formData.amount ? Number(formData.amount) : 0;
      const autoLine = buildApprovalLineByAmount(amountNum);
      payload = {
        is_enterprise_auto: true, company_code: appUser.company_code,
        doc_title: formData.title || '엔터프라이즈 자동전결 기안', requester_uid: appUser.uid,
        requester_name: appUser.user_name || '기안자', total_amount: amountNum,
        current_step_order: 1, total_steps: autoLine.length, approval_line: autoLine, status: "IN_PROGRESS",
        ...(formData.idempotency_key ? { idempotency_key: formData.idempotency_key } : {}),
        ...(formData.attached_file_url ? { attached_file_url: formData.attached_file_url } : {}),
        ...(formData.requester_stamp_url ? { requester_stamp_url: formData.requester_stamp_url } : {})
      };
    } else if (formData.doc_type === "휴가신청서") {
      payload = {
        ...baseData, doc_type: "휴가신청서", employee_name: appUser.user_name || "기안자", uid: appUser.uid,
        type: formData.leave_type, start_date: formData.start_date, end_date: formData.end_date, reason: formData.reason || "",
        ...(typeof formData.leave_hours === 'number' ? { leave_hours: formData.leave_hours } : {}),
        ...(formData.idempotency_key ? { idempotency_key: formData.idempotency_key } : {}),
        ...(formData.attached_file_url ? { attached_file_url: formData.attached_file_url } : {}),
        ...(formData.requester_stamp_url ? { requester_stamp_url: formData.requester_stamp_url } : {})
      };
    } else {
      payload = {
        ...baseData, doc_type: formData.doc_type, title: formData.title, content: formData.content,
        amount: formData.amount ? Number(formData.amount) : null,
        ...(formData.account_code ? { account_code: formData.account_code } : {}),
        ...(formData.date ? { date: formData.date } : {}),
        ...(formData.department_id ? { department_id: formData.department_id } : {}),
        ...(formData.idempotency_key ? { idempotency_key: formData.idempotency_key } : {}),
        ...(formData.attached_file_url ? { attached_file_url: formData.attached_file_url } : {}),
        ...(formData.requester_stamp_url ? { requester_stamp_url: formData.requester_stamp_url } : {}),
        ...(formData.is_enterprise_auto !== undefined && formData.is_enterprise_auto !== null ? { is_enterprise_auto: formData.is_enterprise_auto } : {}),
        ...(formData.budget_override_request ? { budget_override_request: true } : {})
      };
    }

    const res = await fetch("/api/approval/approve", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "CREATE", payload })
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 409) {
        const confirmMsg = `${json.error || ''}\n${t('대표 승인 요청으로 상신할까요?')}`.trim();
        const confirmFn = typeof window !== 'undefined' && window.confirm ? window.confirm : (typeof confirm !== 'undefined' ? confirm : null);
        const confirmed = confirmFn ? confirmFn(confirmMsg) : false;
        if (!confirmed) {
          formData.onCancelled?.();
          return false;
        }
        const retryRes = await fetch("/api/approval/approve", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "CREATE", payload: { ...payload, budget_override_request: true } })
        });
        const retryJson = await retryRes.json().catch(() => ({}));
        if (!retryRes.ok) throw new Error(retryJson.error || t("기안 제출 실패"));
        toast.success(t("대표 승인 요청으로 상신했습니다"));
        const bCheck = retryJson.budget_check;
        if (bCheck && (bCheck.level === 'NOTIFY' || bCheck.level === 'WARN')) {
          const pctStr = bCheck.projected_pct != null ? ` (${bCheck.projected_pct.toFixed(1)}%)` : '';
          const warnText = bCheck.level === 'WARN' ? t('예산 초과 예정') : t('예산 한도 주의');
          toast.warning(`${warnText}${pctStr}`);
        }
        return true;
      }
      throw new Error(json.error || t("기안 제출 실패"));
    }

    const bCheck = json.budget_check;
    if (bCheck && (bCheck.level === 'NOTIFY' || bCheck.level === 'WARN')) {
      const pctStr = bCheck.projected_pct != null ? ` (${bCheck.projected_pct.toFixed(1)}%)` : '';
      const warnText = bCheck.level === 'WARN' ? t('예산 초과 예정') : t('예산 한도 주의');
      toast.warning(`${warnText}${pctStr}`);
    }

    toast.success(formData.is_enterprise_auto ? t("엔터프라이즈 자동전결 기안이 성공적으로 제출되었습니다. (/approval/enterprise 확정)") : t("결재 요청 기안이 제출되었습니다."));
    return true;
  } catch (err: any) {
    console.error(err);
    toast.error(err.message || t("기안 제출 실패"));
    return false;
  }
}

export { reserveApprovalDocAction, processApprovalDocAction } from "./approvalProcessActions";
export { withdrawApprovalDocAction, resubmitApprovalDocAction } from "./approvalWithdrawActions";
