import { describe, it, expect, vi } from 'vitest';
import ExcelJS from 'exceljs';
import { previewImport, commitImport } from './itemMapImport';
import type { CompanyItem } from '@/lib/inventory/companyItems';

vi.mock('@/lib/inventory/companyItems', () => ({
  listCompanyItems: vi.fn(async () => [
    { id: 'it_1', listId: 'L2', ref: {} as any, data: { sku_code: 'CODE_MULTI' } },
    { id: 'it_0', listId: 'L1', ref: {} as any, data: { sku_code: 'CODE_MULTI' } },
    { id: 'it_ok', listId: 'L1', ref: {} as any, data: { sku_code: 'CODE_OK' } },
  ]),
}));
vi.mock('@/lib/branch/serverScope', () => ({ readBranchSwitch: vi.fn(async () => true) }));
vi.mock('@/lib/branch/branchScope', () => ({ canSeeDoc: vi.fn(() => true) }));

async function createXlsx(dataRows: Array<[string, string, string?]>): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Sheet1');
  ws.addRow(['거래처 품번', '우리 품목코드', '단위']);
  for (const r of dataRows) ws.addRow(r);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function buildMockDb(store: { partner?: any; idem?: any; map?: Record<string, any>; failBatchIndex?: number }) {
  const p = store.partner || { partner_id: 'p1', itemmap_count: 0 };
  const idm = store.idem || {};
  const m = store.map || {};
  let batchCalls = 0;
  const batchWrites: number[] = [];

  return {
    getAll: vi.fn(async (...refs: any[]) => {
      return refs.map((ref) => {
        const id = decodeURIComponent(ref.id);
        const exists = m[id] !== undefined;
        return { id, exists, data: () => m[id] };
      });
    }),
    collection: vi.fn(() => ({
      doc: vi.fn((docId: string) => ({
        collection: vi.fn((sub: string) => ({
          doc: vi.fn((targetId: string) => ({
            id: targetId,
            get: vi.fn(async () => ({
              exists: sub === 'System_Idempotency_Logs' ? idm[targetId] !== undefined : (sub === 'EdiPartners' ? p !== null : m[targetId] !== undefined),
              data: () => (sub === 'System_Idempotency_Logs' ? idm[targetId] : (sub === 'EdiPartners' ? p : m[targetId])),
            })),
            collection: vi.fn(() => ({
              doc: vi.fn((mapId: string) => ({ id: mapId })),
              limit: vi.fn(() => ({
                get: vi.fn(async () => ({ docs: Object.keys(m).map((k) => ({ id: k, data: () => m[k] })) })),
              })),
            })),
          })),
          limit: vi.fn(() => ({
            get: vi.fn(async () => ({ docs: Object.keys(m).map((k) => ({ id: k, data: () => m[k] })) })),
          })),
        })),
        get: vi.fn(async () => ({ exists: p !== null, data: () => p })),
      })),
    })),
    runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => {
      const tx = {
        get: vi.fn(async (ref: any) => ref.get()),
        set: vi.fn((ref: any, data: any) => { idm[ref.id] = data; }),
        update: vi.fn((ref: any, data: any) => { if (idm[ref.id]) Object.assign(idm[ref.id], data); }),
      };
      return cb(tx);
    }),
    batch: vi.fn(() => {
      const ops: Array<() => void> = [];
      const currentBatch = batchCalls++;
      return {
        set: vi.fn((ref: any, data: any) => { ops.push(() => { m[decodeURIComponent(ref.id)] = data; }); }),
        update: vi.fn((ref: any, data: any) => {
          ops.push(() => {
            if (ref.id === 'p1') {
              if (data.itemmap_count && typeof (data.itemmap_count as any).operand === 'number') {
                p.itemmap_count = (p.itemmap_count || 0) + (data.itemmap_count as any).operand;
              } else if (typeof data.itemmap_count === 'number') {
                p.itemmap_count = data.itemmap_count;
              }
              if (data.updated_at) p.updated_at = data.updated_at;
              if (data.updated_by) p.updated_by = data.updated_by;
            } else if (idm[ref.id]) {
              Object.assign(idm[ref.id], data);
            }
          });
        }),
        commit: vi.fn(async () => {
          if (store.failBatchIndex === currentBatch) throw new Error('BATCH_FAIL_INJECTED');
          batchWrites.push(ops.length);
          for (const op of ops) op();
        }),
      };
    }),
    getBatchWrites: () => batchWrites,
    store: { p, idm, m },
  };
}

describe('itemMapImport', () => {
  const actor = { uid: 'u1', userData: { company_code: 'COMP_A', role: 'admin' } };
  const sampleItems: CompanyItem[] = [
    { id: 'it_1', listId: 'L2', ref: {} as any, data: { sku_code: 'CODE_MULTI' } },
    { id: 'it_0', listId: 'L1', ref: {} as any, data: { sku_code: 'CODE_MULTI' } },
    { id: 'it_ok', listId: 'L1', ref: {} as any, data: { sku_code: 'CODE_OK' } },
  ];

  it('previews 4 status types, empty, invalid sku, and multi-warehouse handling', async () => {
    const buf = await createXlsx([
      ['P_NEW', 'CODE_OK', 'EA'],
      ['P_EXIST', 'CODE_OK', 'BOX'],
      ['', 'CODE_OK'],
      ['P_NOT_FOUND', 'NON_EXISTING'],
      ['P_DUP', 'CODE_OK'],
      ['P_DUP', 'CODE_OK'],
      ['P~INVALID', 'CODE_OK'],
      ['P_MULTI', 'CODE_MULTI'],
    ]);
    const existing = new Set(['P_EXIST']);
    const res = await previewImport(buf, sampleItems, existing);

    expect(res.rows[0].status).toBe('NEW');
    expect(res.rows[1].status).toBe('UPDATE');
    expect(res.rows[2]).toMatchObject({ status: 'ERROR', reason: 'EMPTY' });
    expect(res.rows[3]).toMatchObject({ status: 'ERROR', reason: 'ITEM_NOT_FOUND' });
    expect(res.rows[5]).toMatchObject({ status: 'ERROR', reason: 'DUP_IN_FILE' });
    expect(res.rows[6]).toMatchObject({ status: 'ERROR', reason: 'INVALID_SKU' });
    expect(res.rows[7]).toMatchObject({ status: 'NEW', item_id: 'it_0', note: 'MULTIPLE_WAREHOUSES' });
  });

  it('rejects invalid excel and >5000 rows in preview', async () => {
    await expect(previewImport(Buffer.from('not an excel'), sampleItems)).rejects.toThrow('INVALID_EXCEL');
    const hugeRows: Array<[string, string]> = Array.from({ length: 5001 }, (_, i) => [`P_${i}`, 'CODE_OK']);
    const hugeBuf = await createXlsx(hugeRows);
    await expect(previewImport(hugeBuf, sampleItems)).rejects.toThrow('TOO_MANY_ROWS');
  });

  it('handles §8-18 commit full matrix: 1,000 lines -> 3 batches, intermediate failure, idempotency, lease', async () => {
    const rows1000: Array<[string, string]> = Array.from({ length: 1000 }, (_, i) => [`P_${i}`, 'CODE_OK']);
    const buf = await createXlsx(rows1000);

    // 1. Intermediate failure on batch 1 (second batch: 400 + 400 + 200)
    const dbFail = buildMockDb({ failBatchIndex: 1 });
    await expect(commitImport(dbFail, actor, 'p1', buf, 'key_1', 1000)).rejects.toThrow('BATCH_FAIL_INJECTED');

    // 2. Same key retry while lease valid -> 409 IMPORT_IN_PROGRESS
    await expect(commitImport(dbFail, actor, 'p1', buf, 'key_1', 1000 + 10_000)).rejects.toThrow('IMPORT_IN_PROGRESS');

    // 3. Same key retry after lease expired (120,001 ms later) -> resumes and succeeds!
    const resResumed = await commitImport(dbFail, actor, 'p1', buf, 'key_1', 1000 + 130_000);
    expect(resResumed.status).toBe(200);
    expect(resResumed.body.created).toBe(1000);
    expect(Object.keys(dbFail.store.m).length).toBe(1000);

    // Check batch sizes <= 500
    const writes = dbFail.getBatchWrites();
    expect(writes.slice(1, 4)).toEqual([402, 402, 202]);
    writes.forEach((w) => expect(w).toBeLessThanOrEqual(500));

    // 4. DONE retry -> 0 writes, stored result
    const doneRes = await commitImport(dbFail, actor, 'p1', buf, 'key_1', 2000);
    expect(doneRes.body.created).toBe(1000);

    // 5. Same key different file -> 409 IDEMPOTENCY_KEY_REUSED
    const diffBuf = await createXlsx([['DIFF_P', 'CODE_OK']]);
    await expect(commitImport(dbFail, actor, 'p1', diffBuf, 'key_1', 2000)).rejects.toThrow('IDEMPOTENCY_KEY_REUSED');

    // 6. 5,000 limit -> 409 ITEMMAP_LIMIT
    const dbLimit = buildMockDb({ partner: { partner_id: 'p1', itemmap_count: 4900 } });
    for (let i = 0; i < 4900; i++) dbLimit.store.m[`EXIST_${i}`] = { partner_sku: `EXIST_${i}` };
    const overBuf = await createXlsx(Array.from({ length: 150 }, (_, i) => [`P_NEW_${i}`, 'CODE_OK']));
    await expect(commitImport(dbLimit, actor, 'p1', overBuf, 'key_lim', 3000)).rejects.toThrow('ITEMMAP_LIMIT');
  });
});
