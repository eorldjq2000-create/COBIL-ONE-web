import { describe, expect, it } from 'vitest';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { assertBalanced } from '@/validators/journalEntry.schema';
import { disposeAsset } from '@/services/finance/fixedAssets/disposal';
import { ensureDisposalAccounts } from '@/services/finance/fixedAssets/ensureDisposalAccounts';

function createMockDb(opts: {
  assets: any[];
  accounts?: Record<string, any>;
  locks?: Record<string, boolean>;
  isolated?: boolean;
  postingMode?: string;
}) {
  const assets = opts.assets;
  const accounts = { ...(opts.accounts || {}) };
  const locks = { ...(opts.locks || {}) };
  const allTxWrites: any[] = [];
  const directWrites: any[] = [];

  const makeDocRef = (path: string, id: string) => ({
    id, path,
    get: async () => {
      if (path.includes('AccountingLocks')) return { exists: !!locks[id], data: () => ({ locked: !!locks[id] }) };
      if (path.includes('Accounts')) return { exists: !!accounts[id], data: () => accounts[id] || null };
      if (path.includes('FixedAssets')) {
        const f = assets.find((a) => a.id === id);
        return { exists: !!f, data: () => (f ? { ...f } : null) };
      }
      return { exists: false, data: () => null };
    },
    create: async (data: any) => { directWrites.push({ type: 'create', path, data }); accounts[id] = data; },
  });

  const db: any = {
    collection: (col: string) => ({
      doc: (docId: string) => ({
        collection: (subCol: string) => ({
          doc: (subId: string) => makeDocRef(`Companies/${docId}/${subCol}/${subId}`, subId),
          limit: (lim: number) => ({
            get: async () => ({
              empty: Object.keys(accounts).length === 0,
              docs: Object.entries(accounts).slice(0, lim).map(([k, v]) => ({ id: k, data: () => v })),
            }),
          }),
        }),
        get: async () => ({ exists: !!opts.isolated, data: () => ({ branch_isolation: !!opts.isolated }) }),
      }),
    }),
    runTransaction: async (fn: any) => {
      const underlyingTx = {
        get: async (ref: any) => {
          const path = ref?.path || '';
          const id = ref?.id || path.split('/').pop() || '';
          if (path.includes('AccountingLocks')) return { exists: !!locks[id], data: () => ({ locked: !!locks[id] }) };
          if (path.includes('FixedAssets')) {
            const a = assets.find((x) => x.id === id);
            return { exists: !!a, data: () => (a ? { ...a } : null) };
          }
          return { exists: false, data: () => null };
        },
        set: (ref: any, data: any) => { allTxWrites.push({ type: 'set', ref, data }); },
        update: (ref: any, data: any) => {
          const path = ref?.path || '';
          const id = ref?.id || path.split('/').pop() || '';
          if (path.includes('FixedAssets')) {
            const idx = assets.findIndex((x) => x.id === id);
            if (idx >= 0) Object.assign(assets[idx], data);
          }
          allTxWrites.push({ type: 'update', ref, data });
        },
      };
      const strictTx = createStrictTx(underlyingTx);
      return fn(strictTx);
    },
  };
  return { db, allTxWrites, directWrites };
}

describe('disposal & ensureDisposalAccounts', () => {
  it('ensureDisposalAccounts: 914, 954 생성 및 멱등성', async () => {
    const { db, directWrites } = createMockDb({ assets: [], accounts: { '101': { active: true } } });
    await ensureDisposalAccounts(db, 'COMP_A');
    expect(directWrites.filter((w) => w.path.includes('914'))).toHaveLength(1);
    expect(directWrites.filter((w) => w.path.includes('954'))).toHaveLength(1);
    await ensureDisposalAccounts(db, 'COMP_A');
    expect(directWrites).toHaveLength(2); // no duplicates
  });

  it('상각 미완료(409 DEP_NOT_CAUGHT_UP) 및 마감 월(409) 시 쓰기 0', async () => {
    const asset = { id: 'FA1', name: '장비', cost: 1000000, accumulated_depreciation: 0, acquired_at: '2026-01-01', last_dep_month: '2026-01', status: 'ACTIVE', is_deleted: false, branch_uid: 'B1' };
    const { db, allTxWrites } = createMockDb({ assets: [asset], locks: { '2026-03': true } });

    await expect(disposeAsset({ db, company_code: 'COMP_A', id: 'FA1', date: '2026-02-15', proceeds: 500000, actor: { uid: 'u1', branch_uid: 'B1' } }))
      .rejects.toThrow('DEP_NOT_CAUGHT_UP');
    expect(allTxWrites).toHaveLength(0);

    asset.last_dep_month = '2026-03';
    await expect(disposeAsset({ db, company_code: 'COMP_A', id: 'FA1', date: '2026-03-15', proceeds: 500000, actor: { uid: 'u1', branch_uid: 'B1' } }))
      .rejects.toThrow();
    expect(allTxWrites).toHaveLength(0);
  });

  it('처분일<취득일, 대금 오류, 2026-02-30 오류 시 거절 및 쓰기 0', async () => {
    const asset = { id: 'FA2', name: '가구', cost: 1000000, accumulated_depreciation: 500000, acquired_at: '2026-05-01', last_dep_month: '2026-05', status: 'ACTIVE', is_deleted: false, branch_uid: 'B1' };
    const { db, allTxWrites } = createMockDb({ assets: [asset] });

    await expect(disposeAsset({ db, company_code: 'COMP_A', id: 'FA2', date: '2026-04-01', proceeds: 100, actor: { uid: 'u1' } })).rejects.toThrow();
    await expect(disposeAsset({ db, company_code: 'COMP_A', id: 'FA2', date: '2026-05-10', proceeds: -1, actor: { uid: 'u1' } })).rejects.toThrow();
    await expect(disposeAsset({ db, company_code: 'COMP_A', id: 'FA2', date: '2026-05-10', proceeds: 1.5, actor: { uid: 'u1' } })).rejects.toThrow();
    await expect(disposeAsset({ db, company_code: 'COMP_A', id: 'FA2', date: '2026-02-30', proceeds: 100, actor: { uid: 'u1' } })).rejects.toThrow();
    expect(allTxWrites).toHaveLength(0);
  });

  it('처분이익, 처분손실, 본전 3경우 전표 분개 및 assertBalanced 통과', async () => {
    const mkAsset = (id: string) => ({ id, name: '자산', cost: 1000000, accumulated_depreciation: 400000, acquired_at: '2026-01-01', last_dep_month: '2026-05', status: 'ACTIVE', is_deleted: false, branch_uid: 'B1' });
    const { db, allTxWrites } = createMockDb({ assets: [mkAsset('G'), mkAsset('L'), mkAsset('B')] });

    // 이익 (장부가 600,000, 대금 700,000 -> 이익 100,000)
    const rG = await disposeAsset({ db, company_code: 'COMP_A', id: 'G', date: '2026-05-10', proceeds: 700000, actor: { uid: 'u1', branch_uid: 'B1' } });
    expect(rG.asset.status).toBe('DISPOSED');
    const jG = allTxWrites.find((w) => w.ref.path.includes('JOURNAL_DISP_G'))?.data;
    expect(assertBalanced(jG)).toBe(true);
    expect(jG.lines.find((l: any) => l.account_code === '914')?.credit).toBe(100000);

    // 손실 (대금 500,000 -> 손실 100,000)
    const rL = await disposeAsset({ db, company_code: 'COMP_A', id: 'L', date: '2026-05-10', proceeds: 500000, actor: { uid: 'u1', branch_uid: 'B1' } });
    const jL = allTxWrites.find((w) => w.ref.path.includes('JOURNAL_DISP_L'))?.data;
    expect(assertBalanced(jL)).toBe(true);
    expect(jL.lines.find((l: any) => l.account_code === '954')?.debit).toBe(100000);

    // 본전 (대금 600,000 -> 손익 0)
    const rB = await disposeAsset({ db, company_code: 'COMP_A', id: 'B', date: '2026-05-10', proceeds: 600000, actor: { uid: 'u1', branch_uid: 'B1' } });
    const jB = allTxWrites.find((w) => w.ref.path.includes('JOURNAL_DISP_B'))?.data;
    expect(assertBalanced(jB)).toBe(true);
    expect(jB.lines.some((l: any) => l.account_code === '914' || l.account_code === '954')).toBe(false);
  });

  it('중복 처분: 같은 본문 200 idempotent vs 다른 본문 409', async () => {
    const asset = { id: 'FA_DUP', name: '비품', cost: 1000000, accumulated_depreciation: 200000, acquired_at: '2026-01-01', last_dep_month: '2026-05', status: 'ACTIVE', is_deleted: false, branch_uid: 'B1' };
    const { db, allTxWrites } = createMockDb({ assets: [asset] });

    const r1 = await disposeAsset({ db, company_code: 'COMP_A', id: 'FA_DUP', date: '2026-05-10', proceeds: 800000, memo: '매각', actor: { uid: 'u1', branch_uid: 'B1' } });
    expect(r1.status).toBe(200);
    const writesCount = allTxWrites.length;

    // Same payload -> 200 idempotent, 0 new writes
    const r2 = await disposeAsset({ db, company_code: 'COMP_A', id: 'FA_DUP', date: '2026-05-10', proceeds: 800000, memo: '매각', actor: { uid: 'u1', branch_uid: 'B1' } });
    expect(r2.status).toBe(200);
    expect(r2.idempotent).toBe(true);
    expect(allTxWrites.length).toBe(writesCount);

    // Different payload -> 409 conflict
    await expect(disposeAsset({ db, company_code: 'COMP_A', id: 'FA_DUP', date: '2026-05-10', proceeds: 700000, memo: '매각', actor: { uid: 'u1', branch_uid: 'B1' } }))
      .rejects.toThrow('ALREADY_DISPOSED');
  });

  it('타 지점 자산 처분 시 403 거절 및 쓰기 0', async () => {
    const asset = { id: 'FA_T', name: '지점자산', cost: 1000000, accumulated_depreciation: 200000, acquired_at: '2026-01-01', last_dep_month: '2026-05', status: 'ACTIVE', is_deleted: false, branch_uid: 'B_BUSAN' };
    const { db, allTxWrites } = createMockDb({ assets: [asset], isolated: true });
    await expect(disposeAsset({ db, company_code: 'COMP_A', id: 'FA_T', date: '2026-05-10', proceeds: 800000, actor: { uid: 'u1', branch_uid: 'B_SEOUL' } }))
      .rejects.toThrow();
    expect(allTxWrites).toHaveLength(0);
  });
});
