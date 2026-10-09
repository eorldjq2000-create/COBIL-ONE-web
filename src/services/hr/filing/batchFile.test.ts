import { describe, it, expect, vi } from 'vitest';
import { generateBatchFile } from './batchFile';
import type { BatchActor } from '@/lib/hr/filing/batchInput';
import type { HrFilingProfile } from '@/lib/hr/insurance/filingColumns';

function makeMockDb(initialData: Record<string, any> = {}) {
  const store = new Map<string, any>(Object.entries(initialData));
  const updates: Array<{ path: string; data: any }> = [];
  let txReadCount = 0;
  const getAllCalls: Array<{ count: number }> = [];

  const makeDoc = (p: string): any => ({
    path: p,
    get: async () => ({ exists: store.has(p), data: () => store.get(p), updateTime: { toMillis: () => 1000 } }),
    collection: (sub: string) => makeCol(`${p}/${sub}`),
  });

  const makeCol = (colPath: string): any => ({
    doc: (id: string) => makeDoc(`${colPath}/${id}`),
    where: () => makeCol(colPath),
    get: async () => ({
      docs: Array.from(store.entries())
        .filter(([k]) => k.startsWith(`${colPath}/`))
        .map(([k, v]) => ({ id: k.split('/').pop(), ref: { path: k }, data: () => v, updateTime: { toMillis: () => 1000 } })),
    }),
  });

  return {
    doc: (p: string) => makeDoc(p),
    collection: (c: string) => makeCol(c),
    getAll: async (...refs: any[]) => {
      getAllCalls.push({ count: refs.length });
      return refs.map((r) => ({ exists: store.has(r.path), data: () => store.get(r.path), updateTime: { toMillis: () => 1000 } }));
    },
    runTransaction: async (fn: any) => fn({
      get: async (r: any) => {
        txReadCount += 1;
        return { exists: store.has(r.path), data: () => store.get(r.path), updateTime: { toMillis: () => 1000 } };
      },
      update: (r: any, d: any) => { updates.push({ path: r.path, data: d }); },
    }),
    _getTxReadCount: () => txReadCount,
    _getGetAllCalls: () => getAllCalls,
    _getUpdates: () => updates,
  };
}

const actor: BatchActor = { uid: 'u_admin', company_code: 'COMP_A', userData: { role: 'admin' } };
const profile: HrFilingProfile = {
  company_name: '테스트', employer_name: '홍길동', business_reg_no: '123-45-67890', insurance_site_no: '12345678901',
};
const acqBatch = {
  id: 'b1', form_id: 'COMWEL_ACQ_2026', status: 'DRAFT', generated_count: 0,
  lines: [{ uid: 'u1', employee_name: '김철수', event_id: 'e1', excluded: false }],
};
const acqEvent = { id: 'e1', uid: 'u1', event_date: '2026-03-01', user_name: '김철수', reason_code: '1', insurance_types: ['NATIONAL_PENSION'] };

describe('batchFile service', () => {
  it('returns 422 and 0 writes when filing has validation error', async () => {
    const db = makeMockDb({
      'Companies/COMP_A/FilingBatches/b1': acqBatch,
      'Companies/COMP_A/InsuranceEvents/e1': { ...acqEvent, reason_code: '999' },
      'Companies/COMP_A/InsuranceStatuses/u1': { uid: 'u1', employee_name: '김철수' },
      'Companies/COMP_A/HrFilingProfile/main': profile,
    });
    const writeEventMock = vi.fn().mockResolvedValue(undefined);
    const res = await generateBatchFile(db as any, actor, 'b1', { rrn: { u1: '9013011234567' } }, { writeEvent: writeEventMock });
    expect(res.status).toBe(422);
    expect(res.code).toBe('FILING_HAS_ERRORS');
    expect(writeEventMock).not.toHaveBeenCalled();
    expect(db._getUpdates()).toHaveLength(0);
  });

  it('generates file, writes 1 DOWNLOAD event, updates batch to GENERATED', async () => {
    const db = makeMockDb({
      'Companies/COMP_A/FilingBatches/b1': acqBatch,
      'Companies/COMP_A/InsuranceEvents/e1': acqEvent,
      'Companies/COMP_A/InsuranceStatuses/u1': { uid: 'u1', employee_name: '김철수' },
      'Companies/COMP_A/HrFilingProfile/main': profile,
    });
    const writeEventMock = vi.fn().mockResolvedValue(undefined);
    const res = await generateBatchFile(db as any, actor, 'b1', { rrn: { u1: '900101-1234567' } }, { writeEvent: writeEventMock });
    expect(res.status).toBe(200);
    expect(res.bytes).toBeDefined();
    expect(writeEventMock).toHaveBeenCalledTimes(1);
    expect(writeEventMock.mock.calls[0][3].k).toBe('DOWNLOAD');

    const updates = db._getUpdates();
    expect(updates).toHaveLength(1);
    expect(updates[0].data.status).toBe('GENERATED');
    expect(updates[0].data.non_pii_payload_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('fails with 503 and 0 state writes if writeEvent throws', async () => {
    const db = makeMockDb({
      'Companies/COMP_A/FilingBatches/b1': acqBatch,
      'Companies/COMP_A/InsuranceEvents/e1': acqEvent,
      'Companies/COMP_A/InsuranceStatuses/u1': { uid: 'u1', employee_name: '김철수' },
      'Companies/COMP_A/HrFilingProfile/main': profile,
    });
    const writeEventMock = vi.fn().mockRejectedValue(new Error('Audit Fail'));
    const res = await generateBatchFile(db as any, actor, 'b1', { rrn: { u1: '9001011234567' } }, { writeEvent: writeEventMock });
    expect(res.status).toBe(503);
    expect(db._getUpdates()).toHaveLength(0);
  });

  it('retries on source change 1st time and succeeds; 2nd time fails with 409', async () => {
    let checkCount = 0;
    const db = makeMockDb({
      'Companies/COMP_A/FilingBatches/b1': acqBatch,
      'Companies/COMP_A/InsuranceEvents/e1': acqEvent,
      'Companies/COMP_A/InsuranceStatuses/u1': { uid: 'u1', employee_name: '김철수' },
      'Companies/COMP_A/HrFilingProfile/main': profile,
    });
    const originalRunTx = db.runTransaction;
    db.runTransaction = async (fn: any) => {
      checkCount += 1;
      if (checkCount === 1) throw new Error('FINGERPRINT_MISMATCH');
      return originalRunTx(fn);
    };
    const writeEventMock = vi.fn().mockResolvedValue(undefined);
    const res1 = await generateBatchFile(db as any, actor, 'b1', { rrn: { u1: '9001011234567' } }, { writeEvent: writeEventMock });
    expect(res1.status).toBe(200);

    db.runTransaction = async () => { throw new Error('FINGERPRINT_MISMATCH'); };
    const res2 = await generateBatchFile(db as any, actor, 'b1', { rrn: { u1: '9001011234567' } }, { writeEvent: writeEventMock });
    expect(res2.status).toBe(409);
    expect(res2.code).toBe('SOURCE_CHANGED');
  });

  it('handles FILED, DISCARDED, and out-of-batch UID inputs', async () => {
    const db = makeMockDb({
      'Companies/COMP_A/FilingBatches/b_filed': { ...acqBatch, id: 'b_filed', status: 'FILED' },
      'Companies/COMP_A/FilingBatches/b_disc': { ...acqBatch, id: 'b_disc', status: 'DISCARDED', lines: [] },
      'Companies/COMP_A/InsuranceEvents/e1': acqEvent,
      'Companies/COMP_A/InsuranceStatuses/u1': { uid: 'u1', employee_name: '김철수' },
      'Companies/COMP_A/HrFilingProfile/main': profile,
    });
    const writeEventMock = vi.fn().mockResolvedValue(undefined);
    const filedRes = await generateBatchFile(db as any, actor, 'b_filed', { rrn: { u1: '9001011234567' } }, { writeEvent: writeEventMock });
    expect(filedRes.status).toBe(200);
    expect(db._getUpdates()).toHaveLength(0);

    const discRes = await generateBatchFile(db as any, actor, 'b_disc', { rrn: {} }, { writeEvent: writeEventMock });
    expect(discRes.status).toBe(409);

    const alienRes = await generateBatchFile(db as any, actor, 'b_filed', { rrn: { unknown_uid: '9001011234567' } }, { writeEvent: writeEventMock });
    expect(alienRes.status).toBe(400);
  });

  it('handles 5,400 payroll documents scale with chunked verification outside tx <= 500 inside', async () => {
    const payrollStore: Record<string, any> = {};
    for (let u = 1; u <= 450; u++) {
      for (let m = 1; m <= 12; m++) {
        const path = `Companies/COMP_A/Payrolls/2026-${String(m).padStart(2, '0')}_u${u}`;
        payrollStore[path] = { month: `2026-${String(m).padStart(2, '0')}`, uid: `u${u}`, employee_name: `직원${u}`, gross_pay: 3000000 };
      }
    }
    const db = makeMockDb({
      'Companies/COMP_A/FilingBatches/b_wage': {
        id: 'b_wage', form_id: 'COMWEL_WAGE_TOTAL_2026', status: 'DRAFT', period: '2026',
        lines: Array.from({ length: 450 }, (_, i) => ({ uid: `u${i + 1}`, employee_name: `직원${i + 1}`, excluded: false })),
      },
      ...payrollStore,
    });
    const writeEventMock = vi.fn().mockResolvedValue(undefined);
    const rrnMap: Record<string, string> = {};
    for (let i = 1; i <= 450; i++) rrnMap[`u${i}`] = '9001011234567';

    const res = await generateBatchFile(db as any, actor, 'b_wage', { rrn: rrnMap }, { writeEvent: writeEventMock });
    expect(res.status).toBe(200);

    const outsideChunks = db._getGetAllCalls().filter((c: any) => c.count > 0);
    expect(outsideChunks.length).toBeGreaterThan(0);
    for (const chunk of outsideChunks) {
      expect(chunk.count).toBeLessThanOrEqual(300);
    }
    expect(db._getTxReadCount()).toBeLessThanOrEqual(500);
  });
});
