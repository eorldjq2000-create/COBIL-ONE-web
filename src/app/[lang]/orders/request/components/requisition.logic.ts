import {
  CreatePurchaseRequestInputSchema,
  type CreatePurchaseRequestInput,
} from '@/lib/purchase/purchaseRequest.schema';

export interface ActorInfo {
  uid?: string;
  role?: string | null;
  canManageWarehouse?: boolean;
}

export interface PurchaseRequestItemRecord {
  item_id: string;
  item_name?: string;
  spec?: string;
  quantity: number;
  est_price?: number;
}

export interface PurchaseRequestRecord {
  id: string;
  pr_number?: string;
  document_no?: string;
  title: string;
  reason?: string;
  needed_by: string;
  request_date?: string;
  department_id?: string;
  requester_name?: string;
  created_by: string;
  created_at?: string;
  status: string;
  effective_status?: string;
  submit_seq?: number;
  approval_id?: string;
  approval_instance_id?: string;
  rfq_id?: string;
  po_id?: string;
  items: PurchaseRequestItemRecord[];
  row_version?: number;
}

export interface RequisitionStatusBadge {
  label: string;
  colorClass: string;
}

export const REQUISITION_STATUS_MAP: Record<string, RequisitionStatusBadge> = {
  DRAFT: { label: '임시저장', colorClass: 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300' },
  SUBMITTED: { label: '결재대기', colorClass: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300' },
  PENDING_APPROVAL: { label: '결재대기', colorClass: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300' },
  PENDING: { label: '결재대기', colorClass: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300' },
  APPROVED: { label: '승인완료', colorClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' },
  REJECTED: { label: '반려', colorClass: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300' },
  WITHDRAWN: { label: '회수', colorClass: 'bg-neutral-200 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400' },
  RFQ_OPEN: { label: '견적요청중', colorClass: 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300' },
  AWARDED: { label: '발주완료', colorClass: 'bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300' },
  CANCELED: { label: '취소', colorClass: 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-500' },
  CANCELLED: { label: '취소', colorClass: 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-500' },
  APPROVAL_MISSING: { label: '결재확인필요', colorClass: 'bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300' },
};

export function getRequisitionStatusBadge(status?: string): RequisitionStatusBadge {
  if (!status) return { label: '미정', colorClass: 'bg-neutral-100 text-neutral-500' };
  return REQUISITION_STATUS_MAP[status] ?? { label: status, colorClass: 'bg-neutral-100 text-neutral-700' };
}

export function validateRequisitionForm(data: unknown): {
  success: boolean;
  data?: CreatePurchaseRequestInput;
  errors?: Record<string, string>;
} {
  const result = CreatePurchaseRequestInputSchema.safeParse(data);
  if (!result.success) {
    const errors: Record<string, string> = {};
    for (const issue of result.error.issues) {
      const pathKey = issue.path.join('.');
      if (!errors[pathKey]) errors[pathKey] = issue.message;
    }
    return { success: false, errors };
  }
  return { success: true, data: result.data };
}

export function copyForResubmit(pr: Partial<PurchaseRequestRecord>): CreatePurchaseRequestInput {
  const items = (pr.items || []).map((item) => ({
    item_id: String(item.item_id || '').trim(),
    item_name: item.item_name ? String(item.item_name).trim() : undefined,
    spec: item.spec ? String(item.spec).trim() : undefined,
    quantity: Number(item.quantity) || 1,
    est_price: typeof item.est_price === 'number' ? Math.max(0, Math.floor(item.est_price)) : undefined,
  }));
  return {
    title: pr.title ? `${pr.title} (재작성)` : '',
    reason: pr.reason ? String(pr.reason) : '',
    needed_by: pr.needed_by ? String(pr.needed_by) : '',
    items,
    department_id: pr.department_id ? String(pr.department_id) : undefined,
  };
}

export function canSubmit(
  pr: { created_by?: string; status?: string } | null | undefined,
  actor: ActorInfo | null | undefined
): boolean {
  if (!pr || !actor?.uid) return false;
  const status = (pr.status || '').toUpperCase();
  return status === 'DRAFT' && (!pr.created_by || pr.created_by === actor.uid);
}

export function canCancel(
  pr: { created_by?: string; status?: string } | null | undefined,
  actor: ActorInfo | null | undefined
): boolean {
  if (!pr || !actor?.uid) return false;
  const status = (pr.status || '').toUpperCase();
  if (['CANCELED', 'CANCELLED', 'AWARDED'].includes(status)) return false;
  const isManager = actor.role === 'admin' || actor.role === 'master' || actor.role === '대표' || !!actor.canManageWarehouse;
  if (isManager) return true;
  const isOwner = !pr.created_by || pr.created_by === actor.uid;
  return isOwner && ['DRAFT', 'SUBMITTED', 'PENDING_APPROVAL', 'PENDING', 'WITHDRAWN', 'REJECTED'].includes(status);
}

export function mapRequisitionRow(item: any): PurchaseRequestRecord {
  return {
    id: item.id,
    pr_number: item.document_no || item.pr_number,
    document_no: item.document_no,
    title: item.title || '',
    reason: item.reason || '',
    needed_by: item.request_date || item.needed_by || '',
    request_date: item.request_date,
    department_id: item.department_id,
    requester_name: item.requester_name,
    created_by: item.created_by || '',
    created_at: item.created_at,
    status: item.cancelled_at ? 'CANCELED' : item.status || 'DRAFT',
    effective_status: item.cancelled_at ? 'CANCELED' : item.status || 'DRAFT',
    approval_instance_id: item.approval_instance_id,
    items: item.items || [],
    row_version: typeof item.row_version === 'number' ? item.row_version : 1,
  };
}
