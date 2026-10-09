import { describe, it, expect, vi } from 'vitest';
import { listPortalUsers } from './portalUserList';
import { PortalError } from '@/lib/portal/portalEmail';

function createMockDb(store: {
  client?: any; users?: any[]; invites?: any[];
  ordersCount?: number; recCount?: number; taxInvoices?: any[]; companySettings?: any;
}) {
  return {
    collection: (col: string) => {
      if (col === 'Companies') {
        return {
          doc: () => ({
            get: async () => ({ exists: true, data: () => store.companySettings || { portal_settings: { show_ledger: true } } }),
            collection: (subCol: string) => {
              if (subCol === 'Clients') return { doc: () => ({ get: async () => ({ exists: !!store.client, data: () => store.client }) }) };
              if (subCol === 'SalesOrders' || subCol === 'clientReceivables') {
                const countVal = subCol === 'SalesOrders' ? (store.ordersCount ?? 0) : (store.recCount ?? 0);
                return { where: vi.fn().mockReturnThis(), count: () => ({ get: async () => ({ data: () => ({ count: countVal }) }) }) };
              }
              if (subCol === 'TaxInvoices') {
                return { where: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), get: async () => ({ docs: (store.taxInvoices ?? []).map((ti) => ({ data: () => ti })) }) };
              }
              return { doc: vi.fn() };
            },
          }),
        };
      }
      if (col === 'PortalUsers') {
        return { where: vi.fn().mockReturnThis(), get: async () => ({ docs: (store.users ?? []).map((u) => ({ id: u.uid || 'u-id', data: () => u })) }) };
      }
      if (col === 'PortalInvites') {
        return { where: vi.fn().mockReturnThis(), get: async () => ({ docs: (store.invites ?? []).map((inv) => ({ id: inv.id || 'inv-id', data: () => inv })) }) };
      }
      return {};
    },
  } as any;
}

describe('listPortalUsers service', () => {
  const cc = 'CC1';
  const clientId = 'CLI1';
  const baseClient = { company_code: cc, client_name: '테스트거래처', status: 'ACTIVE' };

  it('P-5-2 문구 키 두 경우 (RESET 대기 vs INVITE 기한 지남)', async () => {
    const now = 1000000;
    const db = createMockDb({
      client: baseClient,
      users: [
        { uid: 'u-reset', company_code: cc, client_id: clientId, status: 'PENDING_EMAIL', pending_reason: 'RESET' },
        { uid: 'u-invite-exp', company_code: cc, client_id: clientId, status: 'PENDING_EMAIL', pending_reason: 'INVITE', lease_until: now - 100 },
      ],
    });
    const res = await listPortalUsers(db, cc, clientId, now);
    expect(res.users[0].status).toBe('재설정 메일 인증 대기 — 안 되면 재설정 링크 다시 만들기');
    expect(res.users[1].status).toBe('인증 기한 지남 — 다시 초대');
  });

  it('기한 지남 경계(1ms 전: 대기, 1ms 후: 지남) 및 ACTIVE/DISABLED 유지', async () => {
    const leaseUntil = 5000;
    const db = createMockDb({
      client: baseClient,
      users: [
        { uid: 'u-active', company_code: cc, client_id: clientId, status: 'ACTIVE' },
        { uid: 'u-disabled', company_code: cc, client_id: clientId, status: 'DISABLED' },
        { uid: 'u-pending', company_code: cc, client_id: clientId, status: 'PENDING_EMAIL', pending_reason: 'INVITE', lease_until: leaseUntil },
      ],
    });
    const resBefore = await listPortalUsers(db, cc, clientId, leaseUntil - 1);
    expect(resBefore.users[0].status).toBe('ACTIVE');
    expect(resBefore.users[1].status).toBe('DISABLED');
    expect(resBefore.users[2].status).toContain('메일 인증 대기 ·');

    const resAfter = await listPortalUsers(db, cc, clientId, leaseUntil);
    expect(resAfter.users[2].status).toBe('인증 기한 지남 — 다시 초대');
  });

  it('메모리 필터: 쿼리에서 섞여 들어온 다른 거래처·다른 회사 문서 0건', async () => {
    const db = createMockDb({
      client: baseClient,
      users: [
        { uid: 'u1', company_code: cc, client_id: clientId, status: 'ACTIVE' },
        { uid: 'u2', company_code: 'OTHER_CC', client_id: clientId, status: 'ACTIVE' },
        { uid: 'u3', company_code: cc, client_id: 'OTHER_CLI', status: 'ACTIVE' },
      ],
      invites: [
        { id: 'i1', company_code: cc, client_id: clientId, status: 'PENDING', expires_at: 999999 },
        { id: 'i2', company_code: 'OTHER_CC', client_id: clientId, status: 'PENDING', expires_at: 999999 },
        { id: 'i3', company_code: cc, client_id: 'OTHER_CLI', status: 'PENDING', expires_at: 999999 },
        { id: 'i4', company_code: cc, client_id: clientId, status: 'USED', expires_at: 999999 },
      ],
    });
    const res = await listPortalUsers(db, cc, clientId, 1000);
    expect(res.users.map((u) => u.uid)).toEqual(['u1']);
    expect(res.invites.map((i) => i.id)).toEqual(['i1']);
  });

  it('F7 이름만 저장된 세 건수(orders, receivables, invoices) 집계', async () => {
    const db = createMockDb({
      client: baseClient, ordersCount: 3, recCount: 5,
      taxInvoices: [
        { client: '테스트거래처', type: '매출', client_id: null },
        { client: '테스트거래처', type: '매출', client_id: '' },
        { client: '테스트거래처', type: '매출', client_id: 'CLI1' },
      ],
    });
    const res = await listPortalUsers(db, cc, clientId, 1000);
    expect(res.name_only_counts).toEqual({ orders: 3, receivables: 5, invoices: 2 });
  });

  it('거래처 없음 / 삭제 / 다른 회사인 경우 404 NOT_FOUND', async () => {
    await expect(listPortalUsers(createMockDb({ client: null }), cc, clientId)).rejects.toThrow(PortalError);
    await expect(listPortalUsers(createMockDb({ client: { ...baseClient, is_deleted: true } }), cc, clientId)).rejects.toThrow(PortalError);
    await expect(listPortalUsers(createMockDb({ client: { ...baseClient, company_code: 'OTHER_CC' } }), cc, clientId)).rejects.toThrow(PortalError);
  });
});
