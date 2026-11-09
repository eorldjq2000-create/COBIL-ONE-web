import { vi } from 'vitest';

export const COMPANY_X = '11111111-1111-4111-8111-111111111111';
export const COMPANY_Y = '22222222-2222-4222-8222-222222222222';
export const MEMBER = '33333333-3333-4333-8333-333333333333';

const dbMocks = vi.hoisted(() => ({
  query: vi.fn(), connect: vi.fn(), release: vi.fn(),
  memberships: [] as Record<string, unknown>[],
  master: false, active: true, companyActive: true,
}));
export { dbMocks };

vi.mock('@/server/db/pool', () => ({
  getPool: () => ({ connect: dbMocks.connect, query: dbMocks.query }),
}));

export function membership(companyId = COMPANY_X) {
  return { company_id: companyId, member_id: MEMBER,
    membership_id: '44444444-4444-4444-8444-444444444444',
    status: 'ACTIVE', valid_from: '2020-01-01', valid_to: null };
}

export function resetShellDb() {
  dbMocks.master = false;
  dbMocks.active = true;
  dbMocks.companyActive = true;
  dbMocks.memberships = [membership()];
  dbMocks.connect.mockResolvedValue({ query: dbMocks.query, release: dbMocks.release });
  dbMocks.query.mockImplementation(async (sql: string, values: unknown[] = []) => {
    if (/app.resolve_identity/.test(sql)) {
      return { rows: [{ identity: { operator: null, memberships: dbMocks.memberships } }] };
    }
    if (/FROM app.company WHERE/i.test(sql)) {
      const code = values[0] === COMPANY_Y ? 'COMP_Y' : 'COMP_X';
      return { rows: [{ id: values[0], code, company_code: code, name: '회사',
        status: dbMocks.companyActive ? 'ACTIVE' : 'SUSPENDED' }] };
    }
    if (/FROM app.member m/i.test(sql)) {
      return { rows: dbMocks.active ? [{ id: MEMBER, name: '직원', status: 'ACTIVE' }] : [] };
    }
    if (/current_setting/.test(sql)) return { rows: [{ company_wide: true, branches: [] }] };
    if (/FROM app.permission_grant/i.test(sql)) return { rows: dbMocks.master
      ? [{ action: '*', resource: '*', scope: 'COMPANY', scopeId: null }] : [] };
    if (/AS balance/.test(sql)) return { rows: [{ balance: '0' }] };
    if (/AS assigned/.test(sql)) return { rows: [{ assigned: false }] };
    return { rows: [] };
  });
}
