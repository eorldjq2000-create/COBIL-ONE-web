import { describe, it, expect } from 'vitest';
import {
  effectiveStatus,
  canOpenRfq,
  canTransition,
  PurchaseRequestStoredStatus,
  ApprovalDocStatus,
} from './requisitionStatus';

describe('requisitionStatus - effectiveStatus', () => {
  const storedStatuses: PurchaseRequestStoredStatus[] = [
    'DRAFT',
    'PENDING_APPROVAL',
    'RFQ_OPEN',
    'AWARDED',
    'CANCELED',
  ];
  const approvalStatuses: ApprovalDocStatus[] = [
    'PENDING',
    'APPROVED',
    'REJECTED',
    'WITHDRAWN',
  ];

  it('결재 상태 4종 × 저장 상태 5종 전수 검증 (20종)', () => {
    for (const stored of storedStatuses) {
      for (const appStatus of approvalStatuses) {
        const appDoc = { status: appStatus };
        const result = effectiveStatus(stored, appDoc);
        if (stored === 'PENDING_APPROVAL') {
          expect(result).toBe(appStatus);
        } else {
          expect(result).toBe(stored);
        }
      }
    }
  });

  it('결재 문서 null 시 저장 상태 5종 검증', () => {
    for (const stored of storedStatuses) {
      const resultNull = effectiveStatus(stored, null);
      if (stored === 'PENDING_APPROVAL') {
        expect(resultNull).toBe('APPROVAL_MISSING');
      } else {
        expect(resultNull).toBe(stored);
      }
    }
  });
});

describe('requisitionStatus - canOpenRfq', () => {
  const basePr = {
    id: 'pr-100',
    pr_id: 'pr-100',
    status: 'PENDING_APPROVAL' as const,
    submit_seq: 1,
    created_by: 'user-01',
  };

  const validApproval = {
    status: 'APPROVED',
    doc_type: '구매요청서',
    requester_uid: 'user-01',
    idempotency_key: 'pr-pr-100-1',
  };

  it('모든 조건 충족 시 canOpenRfq true 반환', () => {
    expect(canOpenRfq(basePr, validApproval)).toBe(true);
  });

  it('결재 문서 null 시 false 반환', () => {
    expect(canOpenRfq(basePr, null)).toBe(false);
  });

  it('다른 doc_type 일 때 false 반환', () => {
    const wrongDocType = { ...validApproval, doc_type: '지출결의서' };
    expect(canOpenRfq(basePr, wrongDocType)).toBe(false);
  });

  it('다른 requester_uid 일 때 false 반환', () => {
    const wrongUid = { ...validApproval, requester_uid: 'user-99' };
    expect(canOpenRfq(basePr, wrongUid)).toBe(false);
  });

  it('다른 idempotency_key 일 때 false 반환', () => {
    const wrongKey = { ...validApproval, idempotency_key: 'pr-pr-100-2' };
    expect(canOpenRfq(basePr, wrongKey)).toBe(false);
  });

  it('결재 상태가 APPROVED가 아니면 false 반환', () => {
    expect(canOpenRfq(basePr, { ...validApproval, status: 'REJECTED' })).toBe(false);
    expect(canOpenRfq(basePr, { ...validApproval, status: 'PENDING' })).toBe(false);
    expect(canOpenRfq(basePr, { ...validApproval, status: 'WITHDRAWN' })).toBe(false);
  });
});

describe('requisitionStatus - canTransition', () => {
  it('정상 전이 경로 허용', () => {
    expect(canTransition('DRAFT', 'PENDING_APPROVAL')).toBe(true);
    expect(canTransition('PENDING_APPROVAL', 'APPROVED')).toBe(true);
    expect(canTransition('APPROVED', 'RFQ_OPEN')).toBe(true);
    expect(canTransition('RFQ_OPEN', 'AWARDED')).toBe(true);
    expect(canTransition('WITHDRAWN', 'DRAFT')).toBe(true);
  });

  it('비정상 전이 경로 차단', () => {
    expect(canTransition('DRAFT', 'AWARDED')).toBe(false);
    expect(canTransition('AWARDED', 'DRAFT')).toBe(false);
    expect(canTransition('CANCELED', 'RFQ_OPEN')).toBe(false);
  });
});
