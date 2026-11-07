import { describe, it, expect } from 'vitest';
import { SubmitApprovalSchema, ActApprovalSchema } from './types';

describe('Approval Engine Unit Tests', () => {
  it('SubmitApprovalSchema: 정상 및 비정상 입력 검증', () => {
    const valid = {
      document_type: 'PURCHASE_ORDER',
      document_id: '123e4567-e89b-12d3-a456-426614174000',
      amount_krw: '50000000',
    };
    expect(SubmitApprovalSchema.safeParse(valid).success).toBe(true);

    const invalidDocId = {
      document_type: 'EXPENSE',
      document_id: 'not-a-uuid',
      amount_krw: 1000,
    };
    expect(SubmitApprovalSchema.safeParse(invalidDocId).success).toBe(false);

    const missingType = {
      document_id: '123e4567-e89b-12d3-a456-426614174000',
    };
    expect(SubmitApprovalSchema.safeParse(missingType).success).toBe(false);
  });

  it.each([undefined, null])('SubmitApprovalSchema: 금액 %s 거부', (amount) => {
    expect(SubmitApprovalSchema.safeParse({
      document_type: 'EXPENSE',
      document_id: '123e4567-e89b-12d3-a456-426614174000',
      amount_krw: amount,
    }).success).toBe(false);
  });

  it.each(['0', 0, BigInt(0)])('SubmitApprovalSchema: 명시한 금액 %s 보존', (amount) => {
    const parsed = SubmitApprovalSchema.parse({
      document_type: 'EXPENSE',
      document_id: '123e4567-e89b-12d3-a456-426614174000',
      amount_krw: amount,
    });
    expect(parsed.amount_krw).toBe('0');
  });

  it('ActApprovalSchema: action 종류 및 uuid 검증', () => {
    const validApprove = {
      instance_id: '123e4567-e89b-12d3-a456-426614174000',
      action: 'APPROVE',
      comment: '승인합니다',
      expected_version: 1,
    };
    expect(ActApprovalSchema.safeParse(validApprove).success).toBe(true);

    const validWithdraw = {
      instance_id: '123e4567-e89b-12d3-a456-426614174000',
      action: 'WITHDRAW',
    };
    expect(ActApprovalSchema.safeParse(validWithdraw).success).toBe(true);

    const invalidAction = {
      instance_id: '123e4567-e89b-12d3-a456-426614174000',
      action: 'CANCEL',
    };
    expect(ActApprovalSchema.safeParse(invalidAction).success).toBe(false);
  });
});
