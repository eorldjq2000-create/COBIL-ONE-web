import { toast } from 'sonner';
import { v2Fetch } from '@/lib/v2/client';
import { uploadSignaturePng, stampUrlToDataUrl } from '@/lib/approval/uploadSignature';
import type { MobileApprovalDoc } from './types';

export interface ProcessActionResult {
  success: boolean;
  stepDone?: boolean;
  alreadyHandled?: boolean;
}

export interface ProcessActionOptions {
  comment?: string;
  signatureDataUrl?: string;
  token?: string;
  onAlreadyProcessed?: () => void;
  memberId?: string;
  companyId?: string;
  branchId?: string | null;
  idempotencyKey?: string;
}

export async function processMobileApprovalAction(
  doc: MobileApprovalDoc,
  action: 'APPROVED' | 'REJECTED',
  options?: ProcessActionOptions
): Promise<ProcessActionResult> {
  const instanceId = (doc.instance_id as string) || doc.id;
  const v2Action = action === 'APPROVED' ? 'APPROVE' : 'REJECT';
  const expectedVersion =
    typeof doc.row_version === 'number'
      ? doc.row_version
      : typeof doc.expected_version === 'number'
      ? doc.expected_version
      : 0;

  try {
    let signatureFileId: string | undefined;

    // APPROVE 이고 서명(data URL 또는 도장 URL)이 있으면 먼저 uploadSignaturePng 로 업로드
    if (v2Action === 'APPROVE' && options?.signatureDataUrl) {
      let dataUrl = options.signatureDataUrl;
      if (!dataUrl.startsWith('data:image/png;base64,')) {
        dataUrl = await stampUrlToDataUrl(dataUrl);
      }
      const memberId =
        options.memberId ||
        (doc.member_id as string) ||
        (doc.assignee_id as string) ||
        (doc.requester_uid as string) ||
        '00000000-0000-0000-0000-000000000000';

      signatureFileId = await uploadSignaturePng(dataUrl, memberId, {
        companyId: options.companyId,
        branchId: options.branchId,
      });
    }

    const payload: Record<string, unknown> = {
      instance_id: instanceId,
      action: v2Action,
      expected_version: expectedVersion,
    };

    if (options?.comment?.trim()) {
      payload.comment = options.comment.trim();
    }

    // REJECT 에는 signature_file_id 를 넣지 않는다 (서버가 400)
    if (v2Action === 'APPROVE' && signatureFileId) {
      payload.signature_file_id = signatureFileId;
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (options?.idempotencyKey) {
      headers['Idempotency-Key'] = options.idempotencyKey;
    }

    const res = await v2Fetch<{ success?: boolean; stepDone?: boolean }>(
      '/api/v2/engines/approval/act',
      {
        method: 'POST',
        companyId: options?.companyId,
        branchId: options?.branchId,
        headers,
        body: JSON.stringify(payload),
      }
    );

    return { success: true, stepDone: res?.stepDone ?? true };
  } catch (err: unknown) {
    const errorObj = err as Record<string, unknown> | undefined;
    const status = (errorObj?.status ?? errorObj?.statusCode) as number | undefined;
    const code = (errorObj?.code ?? errorObj?.errorCode) as string | undefined;

    if (
      status === 409 ||
      code === 'STEP_ALREADY_PROCESSED' ||
      code === 'VERSION_CONFLICT' ||
      code === 'INVALID_STATUS'
    ) {
      toast.error('이미 처리된 결재 문서입니다.');
      options?.onAlreadyProcessed?.();
      return { success: false, alreadyHandled: true };
    }

    if (status === 400 && code === 'SIGNATURE_REQUIRED') {
      toast.error('서명이 필요합니다');
      return { success: false };
    }

    if (status === 400 && code === 'COMMENT_REQUIRED') {
      toast.error('반려 사유를 입력하세요');
      return { success: false };
    }

    const msg = err instanceof Error ? err.message : '처리 중 오류가 발생했습니다.';
    toast.error(msg);
    return { success: false };
  }
}
