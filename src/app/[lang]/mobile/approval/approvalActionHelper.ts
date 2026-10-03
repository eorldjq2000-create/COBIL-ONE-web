import { toast } from 'sonner';
import type { MobileApprovalDoc } from './types';

export interface ProcessActionResult {
  success: boolean;
  stepDone?: boolean;
  alreadyHandled?: boolean;
}

export async function processMobileApprovalAction(
  doc: MobileApprovalDoc,
  action: 'APPROVED' | 'REJECTED',
  options?: {
    comment?: string;
    signatureDataUrl?: string;
    token?: string;
    onAlreadyProcessed?: () => void;
  }
): Promise<ProcessActionResult> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (options?.token) headers['Authorization'] = `Bearer ${options.token}`;

    const col = doc._originalCollection || doc.collection || 'Approvals';
    const res = await fetch('/api/approval/approve', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        action: 'PROCESS',
        collectionName: col,
        approvalId: doc.id,
        approvalAction: action,
        comment: options?.comment || '',
        expected_step_index: doc.current_step_index ?? 0,
        signatureDataUrl: options?.signatureDataUrl || undefined,
      }),
    });

    if (res.status === 409) {
      toast.error('이미 처리된 결재 문서입니다.');
      options?.onAlreadyProcessed?.();
      return { success: false, alreadyHandled: true };
    }

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `처리 실패 (${res.status})`);
    }

    const resData = await res.json();
    return { success: true, stepDone: resData.stepDone };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : '처리 중 오류가 발생했습니다.';
    toast.error(msg);
    return { success: false };
  }
}
