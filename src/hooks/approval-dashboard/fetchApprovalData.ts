import { Timestamp } from "firebase/firestore";
import type { ApprovalDocItem, ApprovalStepItem } from "./types";

export type ApiFetchFn = (url: string, options?: RequestInit) => Promise<Response>;

interface ApprovalDocsResponse {
  docs?: Record<string, unknown>[];
  rows?: Record<string, unknown>[];
  error?: string;
  truncated?: boolean;
}

interface FetchOptions {
  pending?: boolean;
  userUid?: string;
  userName?: string;
}

function toTimestamp(val: unknown): Timestamp {
  if (val && typeof val === "object" && "toDate" in val && typeof (val as Record<string, unknown>).toDate === "function") {
    return val as Timestamp;
  }
  let ms = 0;
  if (typeof val === "number") {
    ms = val;
  } else if (typeof val === "string") {
    const parsed = Date.parse(val);
    ms = isNaN(parsed) ? Date.now() : parsed;
  } else {
    ms = Date.now();
  }
  return Timestamp.fromMillis(ms);
}

function mapInboxRow(row: Record<string, unknown>, options?: FetchOptions): ApprovalDocItem {
  const instanceId = String(row.instance_id || row.id || "");
  const id = String(row.id || instanceId);
  const docType = String(row.doc_type || row.document_type || "결재기안");
  const title = String(row.title || `${docType} - ${instanceId || id}`);
  const requesterUid = String(row.requester_uid || row.requester_id || "");
  const requesterName = String(row.requester_name || row.requester_id || "기안자");
  const amount = typeof row.amount === "number" ? row.amount : null;
  const status = "PENDING";
  const stepNo = typeof row.step_no === "number" ? row.step_no : 1;
  const approverName = String(row.approver_name || options?.userName || "결재자");
  const approverUid = String(row.approver_uid || row.assignee_id || options?.userUid || "");

  const line: ApprovalStepItem[] = Array.isArray(row.approval_line) && row.approval_line.length > 0
    ? (row.approval_line as ApprovalStepItem[])
    : [
        {
          step: stepNo,
          role: "결재",
          name: approverName,
          uid: approverUid,
          approver_name: approverName,
          approver_uid: approverUid,
          status: "PENDING",
        },
      ];

  return {
    ...row,
    id,
    instance_id: instanceId,
    doc_type: docType,
    title,
    requester_uid: requesterUid,
    requester_name: requesterName,
    approver_name: approverName,
    approver_uid: approverUid,
    amount,
    status,
    current_step_index: typeof row.current_step_index === "number" ? row.current_step_index : (stepNo - 1),
    approval_line: line,
    created_at: toTimestamp(row.activated_at || row.created_at),
  };
}

function mapInstanceRow(row: Record<string, unknown>): ApprovalDocItem {
  const id = String(row.id || "");
  const docType = String(row.doc_type || row.document_type || "결재기안");
  const title = String(row.title || `${docType} - ${id}`);
  const requesterUid = String(row.requester_uid || row.requester_id || "");
  const requesterName = String(row.requester_name || row.requester_id || "기안자");
  const amount = typeof row.amount === "number" ? row.amount : null;
  const rawStatus = String(row.status || "PENDING").toUpperCase();
  const status = rawStatus === "IN_PROGRESS" ? "PENDING" : rawStatus;

  return {
    ...row,
    id,
    instance_id: id,
    doc_type: docType,
    title,
    requester_uid: requesterUid,
    requester_name: requesterName,
    amount,
    status,
    created_at: toTimestamp(row.created_at || row.activated_at || row.updated_at),
  };
}

export async function fetchHybridApprovalDocs(
  company_code: string,
  targetMonth: string,
  apiFetch: ApiFetchFn,
  onTruncated?: () => void,
  options?: FetchOptions
): Promise<ApprovalDocItem[]> {
  if (!company_code || !apiFetch) return [];

  const headers = { "x-company-id": company_code };

  const inboxResPromise = apiFetch("/api/v2/engines/approval/inbox", { headers });
  const instancesResPromise = options?.pending
    ? Promise.resolve(null)
    : apiFetch("/api/v2/r/approval-instances", { headers }).catch(() => null);

  const [inboxRes, instancesRes] = await Promise.all([inboxResPromise, instancesResPromise]);

  if (!inboxRes.ok) {
    const errorData = (await inboxRes.json().catch(() => ({}))) as ApprovalDocsResponse;
    throw new Error(errorData.error || `결재 수신함 조회 실패 (${inboxRes.status})`);
  }

  const inboxData = (await inboxRes.json().catch(() => ({}))) as { rows?: Record<string, unknown>[] };
  const inboxRows = Array.isArray(inboxData?.rows) ? inboxData.rows : [];

  let instanceRows: Record<string, unknown>[] = [];
  if (instancesRes && instancesRes.ok) {
    const instData = (await instancesRes.json().catch(() => ({}))) as { rows?: Record<string, unknown>[] };
    instanceRows = Array.isArray(instData?.rows) ? instData.rows : [];
  }

  if (inboxRows.length >= 200 || instanceRows.length >= 200) {
    onTruncated?.();
  }

  const mappedInbox = inboxRows.map((r) => mapInboxRow(r, options));
  const inboxInstanceIds = new Set(mappedInbox.map((d) => String(d.instance_id || d.id)));

  const mappedInstances = instanceRows
    .filter((r) => !inboxInstanceIds.has(String(r.id || r.instance_id)))
    .map(mapInstanceRow);

  return [...mappedInbox, ...mappedInstances];
}

export async function fetchPendingApprovalDocs(
  company_code: string,
  targetMonth: string,
  apiFetch: ApiFetchFn,
  onTruncated?: () => void,
  options?: FetchOptions
): Promise<ApprovalDocItem[]> {
  return fetchHybridApprovalDocs(company_code, targetMonth, apiFetch, onTruncated, { ...options, pending: true });
}
