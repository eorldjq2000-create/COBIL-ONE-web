import { describe, it, expect } from 'vitest';
import { resolveEhsBranchScope, filterEhsByScope } from './branchScope';
import type { AppUserData } from '@/lib/api-auth';

describe('EHS Branch Scoping', () => {
  it('returns ALL for master or admin users', () => {
    const master = { role: 'master', company_code: 'COMP-1' } as AppUserData;
    expect(resolveEhsBranchScope(master)).toBe('ALL');

    const admin = { role: 'admin', company_code: 'COMP-1' } as AppUserData;
    expect(resolveEhsBranchScope(admin)).toBe('ALL');
  });

  it('filters by user branch when branch is specified', () => {
    const branchStaff = {
      role: 'staff',
      rank: '대리',
      branch_code: 'BR-01',
      company_code: 'COMP-1',
    } as AppUserData;

    const scope = resolveEhsBranchScope(branchStaff);
    expect(scope).toContain('BR-01');
    expect(scope).toContain('공통');

    const items = [
      { id: '1', branch_uid: 'BR-01' },
      { id: '2', branch_uid: 'BR-02' },
      { id: '3', branch_uid: '공통' },
    ];

    const filtered = filterEhsByScope(items, scope);
    expect(filtered.map((x) => x.id)).toEqual(['1', '3']);
  });
});
