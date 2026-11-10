import { describe, expect, it } from 'vitest';
import { DEFAULT_APPROVAL_POLICY } from '@/types/approvalPolicy';
import { ApprovalPolicyValueSchema } from './approvalPolicySchema';
import { UpdateSettingSchema } from './schemas';

describe('ApprovalPolicyValueSchema', () => {
  it('(a) accepts DEFAULT_APPROVAL_POLICY', () => {
    const result = ApprovalPolicyValueSchema.safeParse(DEFAULT_APPROVAL_POLICY);
    expect(result.success).toBe(true);
  });

  it('(b) rejects invalid signPolicyMode', () => {
    const result = ApprovalPolicyValueSchema.safeParse({
      ...DEFAULT_APPROVAL_POLICY,
      signPolicyMode: 'X',
    });
    expect(result.success).toBe(false);
  });

  it('(c) rejects invalid thresholdAmount values (-1, 1.5, 10000000000001)', () => {
    expect(
      ApprovalPolicyValueSchema.safeParse({
        ...DEFAULT_APPROVAL_POLICY,
        thresholdAmount: -1,
      }).success
    ).toBe(false);

    expect(
      ApprovalPolicyValueSchema.safeParse({
        ...DEFAULT_APPROVAL_POLICY,
        thresholdAmount: 1.5,
      }).success
    ).toBe(false);

    expect(
      ApprovalPolicyValueSchema.safeParse({
        ...DEFAULT_APPROVAL_POLICY,
        thresholdAmount: 10_000_000_000_001,
      }).success
    ).toBe(false);
  });

  it('(d) rejects unknown extra fields due to strict mode', () => {
    const result = ApprovalPolicyValueSchema.safeParse({
      ...DEFAULT_APPROVAL_POLICY,
      foo: 'bar',
    });
    expect(result.success).toBe(false);
  });

  it('(e) rejects updated_at and updated_by fields reserved for server', () => {
    expect(
      ApprovalPolicyValueSchema.safeParse({
        ...DEFAULT_APPROVAL_POLICY,
        updated_at: '2026-11-10T00:00:00Z',
      }).success
    ).toBe(false);

    expect(
      ApprovalPolicyValueSchema.safeParse({
        ...DEFAULT_APPROVAL_POLICY,
        updated_by: 'USR_01',
      }).success
    ).toBe(false);
  });

  it('(f) rejects form_policies with more than 100 keys or invalid enum value', () => {
    const policies101: Record<string, string> = {};
    for (let i = 0; i <= 100; i++) {
      policies101[`form_${i}`] = 'FLEXIBLE';
    }
    expect(
      ApprovalPolicyValueSchema.safeParse({
        ...DEFAULT_APPROVAL_POLICY,
        form_policies: policies101,
      }).success
    ).toBe(false);

    expect(
      ApprovalPolicyValueSchema.safeParse({
        ...DEFAULT_APPROVAL_POLICY,
        form_policies: { vacation: 'INVALID_MODE' },
      }).success
    ).toBe(false);
  });

  it('(g) UpdateSettingSchema rejects approval_policy with invalid value', () => {
    const result = UpdateSettingSchema.safeParse({
      setting_key: 'approval_policy',
      value: {
        ...DEFAULT_APPROVAL_POLICY,
        signPolicyMode: 'UNKNOWN_MODE',
      },
    });
    expect(result.success).toBe(false);
  });

  it('(h) UpdateSettingSchema accepts other setting keys without regression', () => {
    const result = UpdateSettingSchema.safeParse({
      setting_key: 'mfa_enforced',
      value: true,
    });
    expect(result.success).toBe(true);
  });
});
