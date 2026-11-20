import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  performApprovalWithdrawAction,
  useApprovalWithdraw,
} from './useApprovalWithdraw';
import { withdrawApprovalDocAction } from '@/hooks/approval-dashboard/approvalActions';
import { toast } from 'sonner';

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');
  return {
    ...actual,
    useState: <T>(init: T) => [init, vi.fn()],
    useCallback: <T extends (...args: unknown[]) => unknown>(fn: T) => fn,
  };
});

vi.mock('@/hooks/approval-dashboard/approvalActions', () => ({
  withdrawApprovalDocAction: vi.fn(),
}));

vi.mock('sonner', () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
  },
}));

describe('useApprovalWithdraw & performApprovalWithdrawAction', () => {
  const mockUser = {
    uid: 'user-drafter-1',
    member_id: 'user-drafter-1',
    company_code: 'COMP_001',
    user_name: '기안자',
  };

  const validDoc = {
    id: 'doc-123',
    status: 'PENDING',
    requester_uid: 'user-drafter-1',
    current_step_index: 0,
    approval_line: [{ uid: 'user-approver-2', status: 'PENDING' }],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('confirm', vi.fn(() => true));
    if (typeof window !== 'undefined') {
      window.confirm = vi.fn(() => true);
    }
  });

  describe('canWithdraw 판정', () => {
    it('기안자 본인의 미처리 PENDING 문서는 canWithdraw가 true', () => {
      const result = useApprovalWithdraw(validDoc, mockUser);
      expect(result.canWithdraw).toBe(true);
    });

    it('타인의 문서는 canWithdraw가 false', () => {
      const otherDoc = { ...validDoc, requester_uid: 'user-other' };
      const result = useApprovalWithdraw(otherDoc, mockUser);
      expect(result.canWithdraw).toBe(false);
    });
  });

  describe('회수 실행 및 onDone / 409 처리', () => {
    it('confirm 취소 시 withdrawApprovalDocAction 및 onDone이 호출되지 않음', async () => {
      vi.stubGlobal('confirm', vi.fn(() => false));
      if (typeof window !== 'undefined') {
        window.confirm = vi.fn(() => false);
      }

      const onDone = vi.fn();
      const success = await performApprovalWithdrawAction(validDoc, mockUser, onDone);

      expect(success).toBe(false);
      expect(withdrawApprovalDocAction).not.toHaveBeenCalled();
      expect(onDone).not.toHaveBeenCalled();
    });

    it('회수 성공 시 withdrawApprovalDocAction 호출 후 onDone 실행', async () => {
      vi.mocked(withdrawApprovalDocAction).mockResolvedValueOnce(true);

      const onDone = vi.fn();
      const success = await performApprovalWithdrawAction(validDoc, mockUser, onDone);

      expect(success).toBe(true);
      expect(withdrawApprovalDocAction).toHaveBeenCalledTimes(1);
      expect(withdrawApprovalDocAction).toHaveBeenCalledWith(
        'doc-123',
        [validDoc],
        mockUser,
        undefined
      );
      expect(onDone).toHaveBeenCalledTimes(1);
    });

    it('서버 409(이미 처리됨/진행 중) 발생 시 안내 토스트 표시 후 onDone(상세 창 닫기) 호출', async () => {
      vi.mocked(withdrawApprovalDocAction).mockRejectedValueOnce({
        status: 409,
        code: 'ALREADY_IN_REVIEW',
        message: '이미 결재가 진행 중이거나 처리 완료되어 회수할 수 없습니다.',
      });

      const onDone = vi.fn();
      const success = await performApprovalWithdrawAction(validDoc, mockUser, onDone);

      expect(success).toBe(false);
      expect(toast.error).toHaveBeenCalledWith(
        '이미 결재가 진행 중이거나 처리 완료되어 회수할 수 없습니다.'
      );
      expect(onDone).toHaveBeenCalledTimes(1);
    });

    it('409 외 일반 시스템 오류(500 등) 발생 시 에러 토스트만 표시하고 onDone은 호출하지 않음', async () => {
      vi.mocked(withdrawApprovalDocAction).mockRejectedValueOnce(
        new Error('네트워크 연결 오류')
      );

      const onDone = vi.fn();
      const success = await performApprovalWithdrawAction(validDoc, mockUser, onDone);

      expect(success).toBe(false);
      expect(toast.error).toHaveBeenCalledWith('네트워크 연결 오류');
      expect(onDone).not.toHaveBeenCalled();
    });

    it('useApprovalWithdraw의 onWithdraw 호출 시 회수 처리 및 onDone 실행', async () => {
      vi.mocked(withdrawApprovalDocAction).mockResolvedValueOnce(true);

      const onDone = vi.fn();
      const hookResult = useApprovalWithdraw(validDoc, mockUser, onDone);

      expect(hookResult.canWithdraw).toBe(true);
      await hookResult.onWithdraw();

      expect(withdrawApprovalDocAction).toHaveBeenCalledTimes(1);
      expect(onDone).toHaveBeenCalledTimes(1);
    });
  });
});
