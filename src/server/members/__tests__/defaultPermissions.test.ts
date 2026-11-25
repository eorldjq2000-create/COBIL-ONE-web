import { describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import {
  applyDefaultMemberPermissions,
  getDefaultMemberGrants,
  isExcludedHrOrAdminResource,
  resolveAccessTransition,
} from '../defaultPermissions';

describe('defaultPermissions (#17) & access suspension transitions', () => {
  it('returns read-only grants for general modules and strictly excludes HR/payroll resources', () => {
    const grants = getDefaultMemberGrants();
    expect(grants.length).toBeGreaterThan(0);

    for (const grant of grants) {
      expect(grant.action).toBe('read');
      expect(grant.scope_type).toBe('COMPANY');
      expect(isExcludedHrOrAdminResource(grant.resource_type)).toBe(false);
    }

    const resourceTypes = new Set(grants.map((g) => g.resource_type));
    const forbidden = [
      'hr',
      'payroll',
      'payroll_run',
      'payroll_result',
      'payroll_result_line',
      'pay_component',
      'withholding_filing',
      'year_end_settlement',
      'leave',
      'leave_request',
      'leave_policy',
      'leave_ledger',
      'attendance',
      'attendance_event',
      'attendance_day',
      'evaluation',
      'evaluation_cycle',
      'staff',
      'members',
      'member',
      'membership',
      'employee',
      'employment_contract',
      'permission',
      'company_setting',
      '*',
    ];

    for (const res of forbidden) {
      expect(resourceTypes.has(res)).toBe(false);
      expect(isExcludedHrOrAdminResource(res)).toBe(true);
    }

    expect(resourceTypes.has('notification_inbox')).toBe(true);
    expect(resourceTypes.has('item')).toBe(true);
    expect(resourceTypes.has('sales_order')).toBe(true);
  });

  it('wires default read-only resources into DB grant helper without HR/payroll', async () => {
    const companyId = randomUUID();
    const memberId = randomUUID();
    const query = vi.fn().mockResolvedValue({ rows: [{ granted_count: 10 }] });

    const count = await applyDefaultMemberPermissions(companyId, memberId, { query });

    expect(query).toHaveBeenCalledTimes(1);
    const [sql, params] = query.mock.calls[0];
    expect(String(sql)).toContain('app.grant_default_member_permissions');
    expect(params[0]).toBe(companyId);
    expect(params[1]).toBe(memberId);
    expect(Array.isArray(params[2])).toBe(true);
    for (const resourceType of params[2] as string[]) {
      expect(isExcludedHrOrAdminResource(resourceType)).toBe(false);
    }
    expect(count).toBe(10);
  });

  it('transitions approval revoke to recoverable SUSPENDED status instead of deletion', () => {
    expect(resolveAccessTransition('ACTIVE', 'REVOKE_APPROVAL')).toEqual({
      nextStatus: 'SUSPENDED',
      apiAction: 'SUSPEND',
      recoverable: true,
      deleted: false,
    });

    expect(resolveAccessTransition('ACTIVE', 'SUSPEND')).toEqual({
      nextStatus: 'SUSPENDED',
      apiAction: 'SUSPEND',
      recoverable: true,
      deleted: false,
    });

    expect(resolveAccessTransition('SUSPENDED', 'RESUME')).toEqual({
      nextStatus: 'ACTIVE',
      apiAction: 'RESUME',
      recoverable: true,
      deleted: false,
    });

    expect(() => resolveAccessTransition('SUSPENDED', 'REVOKE_APPROVAL')).toThrow();
    expect(() => resolveAccessTransition('ENDED', 'REVOKE_APPROVAL')).toThrow();
    expect(() => resolveAccessTransition('ACTIVE', 'RESUME')).toThrow();
  });
});
