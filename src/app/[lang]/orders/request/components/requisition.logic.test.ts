import { describe, it, expect } from 'vitest';
import {
  validateRequisitionForm,
  copyForResubmit,
  canSubmit,
  canCancel,
  getRequisitionStatusBadge,
} from './requisition.logic';
import { kstDateStringAfterDays } from '@/lib/kst';

describe('requisition.logic', () => {
  const validFutureDate = kstDateStringAfterDays(7);

  describe('변형 입력 폼 검증 (validateRequisitionForm)', () => {
    it('빈 폼 입력 시 실패해야 한다', () => {
      const res = validateRequisitionForm({});
      expect(res.success).toBe(false);
      expect(res.errors).toBeDefined();
    });

    it('품목이 0개인 경우 실패해야 한다', () => {
      const res = validateRequisitionForm({
        title: '신규 자재 요청',
        needed_by: validFutureDate,
        items: [],
      });
      expect(res.success).toBe(false);
      expect(res.errors?.['items']).toBeDefined();
    });

    it('품목이 51개인 경우(50개 초과) 실패해야 한다', () => {
      const items = Array.from({ length: 51 }, (_, i) => ({
        item_id: `ITEM_${i + 1}`,
        quantity: 1,
      }));
      const res = validateRequisitionForm({
        title: '대량 품목 요청',
        needed_by: validFutureDate,
        items,
      });
      expect(res.success).toBe(false);
      expect(res.errors?.['items']).toBeDefined();
    });

    it('수량이 0인 경우 실패해야 한다', () => {
      const res = validateRequisitionForm({
        title: '수량 0 테스트',
        needed_by: validFutureDate,
        items: [{ item_id: 'ITEM_1', quantity: 0 }],
      });
      expect(res.success).toBe(false);
      expect(res.errors?.['items.0.quantity']).toBeDefined();
    });

    it('수량이 소수인 경우 실패해야 한다', () => {
      const res = validateRequisitionForm({
        title: '수량 소수 테스트',
        needed_by: validFutureDate,
        items: [{ item_id: 'ITEM_1', quantity: 1.5 }],
      });
      expect(res.success).toBe(false);
      expect(res.errors?.['items.0.quantity']).toBeDefined();
    });

    it('수량이 문자열인 경우 실패해야 한다', () => {
      const res = validateRequisitionForm({
        title: '수량 문자열 테스트',
        needed_by: validFutureDate,
        items: [{ item_id: 'ITEM_1', quantity: '10' as any }],
      });
      expect(res.success).toBe(false);
      expect(res.errors?.['items.0.quantity']).toBeDefined();
    });

    it('needed_by가 과거 날짜인 경우 실패해야 한다', () => {
      const res = validateRequisitionForm({
        title: '과거 일자 테스트',
        needed_by: '2020-01-01',
        items: [{ item_id: 'ITEM_1', quantity: 5 }],
      });
      expect(res.success).toBe(false);
      expect(res.errors?.['needed_by']).toBeDefined();
    });

    it('유효한 입력일 경우 통과해야 한다', () => {
      const res = validateRequisitionForm({
        title: '정상 구매 요청',
        needed_by: validFutureDate,
        items: [{ item_id: 'ITEM_1', item_name: '볼트', quantity: 10, est_price: 500 }],
      });
      expect(res.success).toBe(true);
      expect(res.data?.title).toBe('정상 구매 요청');
    });
  });

  describe('반려 건 복사 (copyForResubmit)', () => {
    it('복사 시 status, approval_id, id, pr_number 등이 제거되어야 한다', () => {
      const rejectedPr = {
        id: 'PR_123',
        pr_number: 'PR-20261008-001',
        title: '모니터 구매',
        reason: '품질 사유로 반려됨',
        needed_by: validFutureDate,
        department_id: 'DEP_DEV',
        status: 'REJECTED',
        approval_id: 'APPR_999',
        submit_seq: 1,
        created_by: 'USER_A',
        items: [{ item_id: 'IT_MON', item_name: '델 모니터', quantity: 2, est_price: 350000 }],
      };

      const copied = copyForResubmit(rejectedPr);
      expect((copied as any).id).toBeUndefined();
      expect((copied as any).pr_number).toBeUndefined();
      expect((copied as any).status).toBeUndefined();
      expect((copied as any).approval_id).toBeUndefined();
      expect((copied as any).submit_seq).toBeUndefined();
      expect(copied.title).toContain('모니터 구매');
      expect(copied.items).toHaveLength(1);
      expect(copied.items[0].item_id).toBe('IT_MON');
    });
  });

  describe('상태별 버튼 활성 매트릭스 (본인/타인/구매담당)', () => {
    const owner = { uid: 'USER_OWNER', role: 'staff' };
    const other = { uid: 'USER_OTHER', role: 'staff' };
    const manager = { uid: 'USER_MGR', role: 'staff', canManageWarehouse: true };

    const makePr = (status: string) => ({
      id: 'PR_1',
      created_by: 'USER_OWNER',
      status,
    });

    it('본인: DRAFT는 상신 및 취소 가능', () => {
      const pr = makePr('DRAFT');
      expect(canSubmit(pr, owner)).toBe(true);
      expect(canCancel(pr, owner)).toBe(true);
    });

    it('본인: PENDING_APPROVAL은 상신 불가, 취소 가능', () => {
      const pr = makePr('PENDING_APPROVAL');
      expect(canSubmit(pr, owner)).toBe(false);
      expect(canCancel(pr, owner)).toBe(true);
    });

    it('본인: APPROVED는 상신 불가, 취소 불가(구매담당자만 가능)', () => {
      const pr = makePr('APPROVED');
      expect(canSubmit(pr, owner)).toBe(false);
      expect(canCancel(pr, owner)).toBe(false);
    });

    it('본인: AWARDED 또는 CANCELED는 상신/취소 불가', () => {
      expect(canCancel(makePr('AWARDED'), owner)).toBe(false);
      expect(canCancel(makePr('CANCELED'), owner)).toBe(false);
    });

    it('타인: 모든 상태에서 상신 및 취소 불가', () => {
      expect(canSubmit(makePr('DRAFT'), other)).toBe(false);
      expect(canCancel(makePr('DRAFT'), other)).toBe(false);
      expect(canCancel(makePr('PENDING_APPROVAL'), other)).toBe(false);
      expect(canCancel(makePr('APPROVED'), other)).toBe(false);
    });

    it('구매담당: 타인 문서의 DRAFT는 상신 불가하지만 취소는 가능', () => {
      expect(canSubmit(makePr('DRAFT'), manager)).toBe(false);
      expect(canCancel(makePr('DRAFT'), manager)).toBe(true);
    });

    it('구매담당: APPROVED/RFQ_OPEN 상태도 취소 가능, AWARDED는 취소 불가', () => {
      expect(canCancel(makePr('APPROVED'), manager)).toBe(true);
      expect(canCancel(makePr('RFQ_OPEN'), manager)).toBe(true);
      expect(canCancel(makePr('AWARDED'), manager)).toBe(false);
    });
  });

  describe('상태 배지 매핑 (getRequisitionStatusBadge)', () => {
    it('각 상태별 라벨과 스타일 클래스를 반환해야 한다', () => {
      expect(getRequisitionStatusBadge('DRAFT').label).toBe('임시저장');
      expect(getRequisitionStatusBadge('APPROVED').label).toBe('승인완료');
      expect(getRequisitionStatusBadge('REJECTED').label).toBe('반려');
      expect(getRequisitionStatusBadge('UNKNOWN').label).toBe('UNKNOWN');
    });
  });
});
