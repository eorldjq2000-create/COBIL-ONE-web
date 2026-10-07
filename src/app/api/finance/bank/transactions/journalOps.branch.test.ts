import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { P, bankTx, useFake } from './fakeDb.testkit';

const auth = vi.hoisted(() => ({ verifyUser: vi.fn(), write: vi.fn(), view: vi.fn() }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: auth.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: auth.write }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: auth.view }));
vi.mock('@/lib/firebaseAdmin', async () => ({ db: (await import('./fakeDb.testkit')).proxyDb() }));

import { POST as journal } from './[id]/journal/route';

const ctx = { params: Promise.resolve({ id: 'T1' }) };
const post = (body: unknown) => new NextRequest('http://localhost/x', { method: 'POST', body: JSON.stringify(body) });
const T = `${P}BankTransactions/T1`;
const CLIENT = { [`${P}Clients/C9`]: { client_name: '가나다상사' } };

describe('journalOps branch isolation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.write.mockResolvedValue(true);
  });

  it('(a) 작성자 branch_uid B1 -> B1 기록 (원천 거래 지점 없을 때)', async () => {
    auth.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'U1',
      userData: { company_code: 'C1', role: 'admin', branch: 'B1', branch_uid: 'B1' },
    });
    const f = useFake({ [T]: bankTx(), ...CLIENT });
    const res = await post({ template: 'COLLECTION', client_id: 'C9' });
    const out = await journal(res, ctx);
    expect(out.status).toBe(201);
    const jid = (await out.json()).journalId;

    const j = f.store[`${P}JournalEntries/${jid}`] as any;
    expect(j.branch_uid).toBe('B1');

    const ledger = f.store[`${P}clientReceivables/COL_${jid}`] as any;
    expect(ledger.branch_uid).toBe('B1');
  });

  it('(b) 작성자 지점 없음 -> HQ 기록', async () => {
    auth.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'U1',
      userData: { company_code: 'C1', role: 'admin' },
    });
    const f = useFake({ [T]: bankTx(), ...CLIENT });
    const res = await post({ template: 'COLLECTION', client_id: 'C9' });
    const out = await journal(res, ctx);
    expect(out.status).toBe(201);
    const jid = (await out.json()).journalId;

    const j = f.store[`${P}JournalEntries/${jid}`] as any;
    expect(j.branch_uid).toBe('HQ');
  });

  it('(c) payload branch_uid X 위조 시도 -> 무시', async () => {
    auth.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'U1',
      userData: { company_code: 'C1', role: 'admin', branch: 'B2', branch_uid: 'B2' },
    });
    const f = useFake({ [T]: bankTx(), ...CLIENT });
    const res = await post({ template: 'COLLECTION', client_id: 'C9', branch_uid: 'X_HACK' });
    const out = await journal(res, ctx);
    expect(out.status).toBe(201);
    const jid = (await out.json()).journalId;

    const j = f.store[`${P}JournalEntries/${jid}`] as any;
    expect(j.branch_uid).toBe('B2');
  });

  it('(d) 원천 거래(BankTransactions)에 branch_uid B3 존재 시 파생 전표에 B3 우선 기록', async () => {
    auth.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'U1',
      userData: { company_code: 'C1', role: 'admin', branch_uid: 'B1' },
    });
    const f = useFake({ [T]: bankTx({ branch_uid: 'B3' }), ...CLIENT });
    const res = await post({ template: 'COLLECTION', client_id: 'C9' });
    const out = await journal(res, ctx);
    expect(out.status).toBe(201);
    const jid = (await out.json()).journalId;

    const j = f.store[`${P}JournalEntries/${jid}`] as any;
    expect(j.branch_uid).toBe('B3');

    const ledger = f.store[`${P}clientReceivables/COL_${jid}`] as any;
    expect(ledger.branch_uid).toBe('B3');
  });

  it('(f) 기존 거절 (권한 없음) -> 쓰기 0회', async () => {
    auth.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'U1',
      userData: { company_code: 'C1', role: 'staff' },
    });
    auth.write.mockResolvedValue(false);
    const f = useFake({ [T]: bankTx(), ...CLIENT });
    const beforeCount = Object.keys(f.store).length;

    const res = await post({ template: 'COLLECTION', client_id: 'C9' });
    const out = await journal(res, ctx);
    expect(out.status).toBe(403);
    expect(Object.keys(f.store).length).toBe(beforeCount);
  });
});
