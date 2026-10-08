import { z } from 'zod';

export class RequisitionError extends Error {
  constructor(message: string, public status: number, public code?: string) {
    super(message);
    this.name = 'RequisitionError';
  }
}

export const PurchaseRequestItemSchema = z.object({
  item_id: z.string().min(1, '품목 ID는 필수입니다.'),
  item_name: z.string().optional(),
  spec: z.string().optional(),
  quantity: z
    .number()
    .int('수량은 정수여야 합니다.')
    .positive('수량은 1 이상이어야 합니다.'),
  est_price: z.number().nonnegative('예상 단가는 0 이상이어야 합니다.').optional().nullable(),
});

export const CreatePurchaseRequestSchema = z.object({
  title: z.string().trim().min(1, '제목을 입력해주세요.').max(100, '제목은 100자 이하여야 합니다.'),
  reason: z.string().trim().max(500, '사유는 500자 이하여야 합니다.').optional().default(''),
  needed_by: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '필요기한은 YYYY-MM-DD 형식이어야 합니다.'),
  items: z.array(PurchaseRequestItemSchema).min(1, '최소 1개 이상의 품목이 필요합니다.').max(50, '최대 50개 품목까지 가능합니다.'),
});

export const UpdatePurchaseRequestSchema = z.object({
  title: z.string().trim().min(1, '제목을 입력해주세요.').max(100, '제목은 100자 이하여야 합니다.').optional(),
  reason: z.string().trim().max(500, '사유는 500자 이하여야 합니다.').optional(),
  needed_by: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '필요기한은 YYYY-MM-DD 형식이어야 합니다.').optional(),
  items: z.array(PurchaseRequestItemSchema).min(1, '최소 1개 이상의 품목이 필요합니다.').max(50, '최대 50개 품목까지 가능합니다.').optional(),
});

export type PurchaseRequestItem = z.infer<typeof PurchaseRequestItemSchema>;
export type CreatePurchaseRequestInput = z.input<typeof CreatePurchaseRequestSchema>;
export type UpdatePurchaseRequestInput = z.input<typeof UpdatePurchaseRequestSchema>;

export type RequisitionEffectiveStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'WITHDRAWN'
  | 'RFQ_OPEN'
  | 'AWARDED'
  | 'CANCELED'
  | 'APPROVAL_MISSING';

export interface PurchaseRequestDoc {
  id: string;
  pr_number: string;
  title: string;
  reason: string;
  needed_by: string;
  items: PurchaseRequestItem[];
  status: 'DRAFT' | 'PENDING_APPROVAL' | 'RFQ_OPEN' | 'AWARDED' | 'CANCELED';
  submit_seq: number;
  approval_id: string | null;
  rfq_id: string | null;
  po_id: string | null;
  department_id: string | null;
  requester_name: string;
  branch_uid: string;
  created_by: string;
  created_at: string;
  updated_at?: string;
  submitted_at?: string;
  canceled_at?: string;
  canceled_by?: string;
  effectiveStatus?: RequisitionEffectiveStatus;
}

export function deriveEffectiveStatus(
  status: string,
  approvalDoc: { status?: string } | null | undefined,
  hasApprovalId: boolean
): RequisitionEffectiveStatus {
  if (status === 'CANCELED') return 'CANCELED';
  if (status === 'DRAFT') return 'DRAFT';
  if (status === 'RFQ_OPEN') return 'RFQ_OPEN';
  if (status === 'AWARDED') return 'AWARDED';

  if (status === 'PENDING_APPROVAL' || hasApprovalId) {
    if (!approvalDoc) {
      return 'APPROVAL_MISSING';
    }
    const appStatus = approvalDoc.status;
    if (appStatus === 'APPROVED') return 'APPROVED';
    if (appStatus === 'REJECTED') return 'REJECTED';
    if (appStatus === 'WITHDRAWN' || appStatus === 'CANCELED') return 'WITHDRAWN';
    return 'PENDING_APPROVAL';
  }

  return (status as RequisitionEffectiveStatus) || 'DRAFT';
}
