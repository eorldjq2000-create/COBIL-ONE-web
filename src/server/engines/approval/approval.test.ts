import { describe, it, expect } from 'vitest';
import { SubmitApprovalSchema, ActApprovalSchema } from './types';
import { randomUUID } from 'node:crypto';
import { Conditions, DefinitionSchema, FormSchema } from './schema';
import { validateForm } from './form';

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

  it('ActApprovalSchema: comment 앞뒤 공백 trim 검증', () => {
    const parsed = ActApprovalSchema.safeParse({
      instance_id: '123e4567-e89b-12d3-a456-426614174000',
      action: 'APPROVE',
      comment: '  가  ',
      expected_version: 1,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.comment).toBe('가');
    }
  });

  it('ActApprovalSchema: comment 1001자 실패', () => {
    const res = ActApprovalSchema.safeParse({
      instance_id: '123e4567-e89b-12d3-a456-426614174000',
      action: 'APPROVE',
      comment: 'a'.repeat(1001),
      expected_version: 1,
    });
    expect(res.success).toBe(false);
  });

  it('ActApprovalSchema: signature_file_id uuid 허용 및 형식 틀린 값 거부', () => {
    const base = { instance_id: '123e4567-e89b-12d3-a456-426614174000', action: 'APPROVE', expected_version: 1 };
    expect(ActApprovalSchema.safeParse({ ...base, signature_file_id: '123e4567-e89b-12d3-a456-426614174001' }).success).toBe(true);
    expect(ActApprovalSchema.safeParse({ ...base, signature_file_id: 'not-uuid' }).success).toBe(false);
  });

  it('SubmitApprovalSchema: signature_file_id 허용 및 옛 signature_id 거부(strict)', () => {
    const base = { document_type: 'PURCHASE_ORDER', document_id: '123e4567-e89b-12d3-a456-426614174000', amount_krw: '50000' };
    expect(SubmitApprovalSchema.safeParse({ ...base, signature_file_id: '123e4567-e89b-12d3-a456-426614174001' }).success).toBe(true);
    expect(SubmitApprovalSchema.safeParse({ ...base, signature_id: '123e4567-e89b-12d3-a456-426614174001' }).success).toBe(false);
  });
});

describe('W4 strict approval contracts', () => {
  const valid = { document_type: 'PURCHASE_ORDER', document_id: randomUUID(), amount_krw: '11000' };
  it.each(['', ' ', null, 'purchase_order', 'PURCHASE%2CORDER', 'PURCHASE,ORDER'])('rejects document type %s', documentType => {
    expect(SubmitApprovalSchema.safeParse({ ...valid, document_type: documentType }).success).toBe(false);
  });
  it.each(['', ' ', null, '%2C', `${valid.document_id},${valid.document_id}`])('rejects document id %s', id => {
    expect(SubmitApprovalSchema.safeParse({ ...valid, document_id: id }).success).toBe(false);
  });
  it.each([-1, 0.5, Number.MAX_SAFE_INTEGER + 1, '', ' ', '-1', '01', '1.0', '1e3', '9223372036854775808'])('rejects unsafe money %s', amount => {
    expect(SubmitApprovalSchema.safeParse({ ...valid, amount_krw: amount }).success).toBe(false);
  });
  it('preserves bigint maximum and canonicalizes uppercase UUIDs', () => {
    const parsed = SubmitApprovalSchema.parse({ ...valid, document_id: valid.document_id.toUpperCase(), amount_krw: '9223372036854775807' });
    expect(parsed.document_id).toBe(valid.document_id);
    expect(parsed.amount_krw).toBe('9223372036854775807');
  });
  it.each(['company_id', 'requester_id', 'role', 'status'])('rejects a client supplied %s', key => {
    expect(SubmitApprovalSchema.safeParse({ ...valid, [key]: randomUUID() }).success).toBe(false);
  });
  it.each([0, -1, 0.1, 2147483648, null, '1'])('rejects invalid versions %s', version => {
    expect(ActApprovalSchema.safeParse({ instance_id: valid.document_id, action: 'APPROVE', expected_version: version }).success).toBe(false);
  });
  it('rejects duplicate attachment identifiers after UUID normalization', () => {
    const id = randomUUID();
    expect(SubmitApprovalSchema.safeParse({ ...valid, attachment_ids: [id, id.toUpperCase()] }).success).toBe(false);
  });
  it('permits only the condition DSL and an ordered money interval', () => {
    expect(Conditions.safeParse({ amount_gte: '11000', amount_lt: '11001' }).success).toBe(true);
    expect(Conditions.safeParse({ amount_gte: '11000', amount_lt: '11000' }).success).toBe(false);
    expect(Conditions.safeParse({ expression: 'process.exit()' }).success).toBe(false);
    expect(Conditions.safeParse({ org_unit_ids: [] }).success).toBe(false);
  });
  const step = { step_no: 1, approver_rule: { type: 'MEMBER', member_id: randomUUID() } };
  const definition = { code: 'PO', document_type: 'PURCHASE_ORDER', condition: {}, form: { fields: [] }, steps: [step] };
  it('rejects duplicate stages, duplicate members and invalid quorum policy', () => {
    expect(DefinitionSchema.safeParse({ ...definition, steps: [step, step] }).success).toBe(false);
    expect(DefinitionSchema.safeParse({ ...definition, steps: [
      { ...step, parallel_group: 'one' }, { ...step, parallel_group: 'two' },
    ] }).success).toBe(false);
    expect(DefinitionSchema.safeParse({ ...definition, steps: [{ ...step, completion_rule: 'QUORUM' }] }).success).toBe(false);
    expect(DefinitionSchema.safeParse({ ...definition, steps: [{ ...step, completion_rule: 'ANY', quorum_count: 1 }] }).success).toBe(false);
  });
  it('validates required fields, exact dates and source-owned files without accepting extra fields', () => {
    const id = randomUUID();
    const spec = FormSchema.parse({ fields: [
      { key: 'title', type: 'TEXT', required: true, max_length: 4 },
      { key: 'agreed', type: 'CONSENT', required: true },
      { key: 'day', type: 'DATE', required: true },
      { key: 'file', type: 'FILE', required: true },
    ] });
    const values = { title: 'title', agreed: true, day: '2028-02-29', file: id };
    expect(() => validateForm(spec, values, [id])).toThrow();
    const good = { ...values, title: 'yes' };
    expect(validateForm(spec, good, [id])).toEqual(good);
    expect(() => validateForm(spec, { ...good, agreed: false }, [id])).toThrow();
    expect(() => validateForm(spec, { ...good, day: '2026-02-29' }, [id])).toThrow();
    expect(() => validateForm(spec, good, [])).toThrow();
    expect(() => validateForm(spec, { ...good, ignored: true }, [id])).toThrow();
  });
  it('PGR35-SIG: ActApprovalSchema 및 SubmitApprovalSchema 서명 필드 검증', () => {
    const fileId = randomUUID();
    const actValid = { instance_id: valid.document_id, action: 'APPROVE', expected_version: 1, signature_file_id: fileId };
    expect(ActApprovalSchema.safeParse(actValid).success).toBe(true);
    expect(ActApprovalSchema.safeParse({ ...actValid, signature_file_id: 'not-a-uuid' }).success).toBe(false);
    expect(SubmitApprovalSchema.safeParse({ ...valid, signature_file_id: fileId }).success).toBe(true);
    expect(SubmitApprovalSchema.safeParse({ ...valid, signature_file_id: 'not-a-uuid' }).success).toBe(false);
    expect(SubmitApprovalSchema.safeParse({ ...valid, signature_id: fileId }).success).toBe(false);
  });
});
