import { useState, useCallback } from 'react';
import { canWithdrawDoc } from '@/lib/approval/lineHelpers';
import { withdrawApprovalDocAction } from '@/hooks/approval-dashboard/approvalActions';
import type { AppUser } from '@/contexts/AuthContext';
import type { ApprovalDocItem } from '@/hooks/approval-dashboard/types';
import { toast } from 'sonner';

export interface UseApprovalWithdrawReturn {
  canWithdraw: boolean;
  onWithdraw: () => Promise<void>;
  handleWithdraw: () => Promise<void>;
  processing: boolean;
  isWithdrawing: boolean;
}

export async function performApprovalWithdrawAction(
  doc: unknown,
  appUser: unknown,
  onDone?: () => void,
  comment?: string
): Promise<boolean> {
  const targetDoc = doc as ApprovalDocItem | null | undefined;
  const user = appUser as AppUser | null | undefined;

  if (!targetDoc?.id || !user?.member_id) {
    return false;
  }

  if (!canWithdrawDoc(targetDoc, user.member_id)) {
    return false;
  }

  const getConfirm = () => {
    if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
      return window.confirm;
    }
    const g = globalThis as { confirm?: (msg?: string) => boolean };
    if (typeof g !== 'undefined' && typeof g.confirm === 'function') {
      return g.confirm;
    }
    return undefined;
  };

  const confirmFn = getConfirm();
  const confirmed = confirmFn ? confirmFn('결재를 회수하시겠습니까?') : true;
  if (!confirmed) {
    return false;
  }

  try {
    const success = await withdrawApprovalDocAction(
      targetDoc.id,
      [targetDoc],
      user,
      comment
    );

    if (success) {
      onDone?.();
      return true;
    }
    return false;
  } catch (err: unknown) {
    const e = err as { status?: number; code?: number | string; message?: string };
    const is409 = e?.status === 409 || e?.code === 409 || e?.code === 'ALREADY_IN_REVIEW' ||
      (typeof e?.message === 'string' && (
        e.message.includes('이미') || e.message.includes('409') || e.message.includes('진행 중')
      ));

    if (is409) {
      toast.error(e?.message || '이미 결재가 진행 중이거나 처리 완료되어 회수할 수 없습니다.');
      onDone?.();
      return false;
    }

    toast.error(e?.message || '결재 회수에 실패했습니다.');
    return false;
  }
}

export function useApprovalWithdraw(
  doc: unknown,
  appUser: unknown,
  onDone?: () => void
): UseApprovalWithdrawReturn {
  const [processing, setProcessing] = useState(false);

  const targetDoc = doc as ApprovalDocItem | null | undefined;
  const user = appUser as AppUser | null | undefined;

  const canWithdraw = Boolean(
    targetDoc && user?.member_id && canWithdrawDoc(targetDoc, user.member_id)
  );

  const userUid = user?.member_id;
  const userCompany = user?.company_code;

  const onWithdraw = useCallback(async () => {
    if (!canWithdraw || processing) return;
    setProcessing(true);
    try {
      await performApprovalWithdrawAction(doc, appUser, onDone);
    } finally {
      setProcessing(false);
    }
  }, [canWithdraw, processing, doc, userUid, userCompany, onDone]);

  return {
    canWithdraw,
    onWithdraw,
    handleWithdraw: onWithdraw,
    processing,
    isWithdrawing: processing,
  };
}
