import { describe, it, expect, vi } from 'vitest';
import ExcelJS from 'exceljs';
import { commitImport } from './itemMapImport';
import { putItemMapLine, deleteItemMapLine } from './itemMapService';

vi.mock('@/lib/inventory/companyItems', () => ({
  listCompanyItems: vi.fn(async () => [
    { id: 'it_ok', listId: 'L1', ref: {} as any, data: { sku_code: 'CODE_OK' } },
    { id: 'it_extra', listId: 'L1', ref: {} as any, data: { sku_code: 'CODE_EXTRA' } },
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

function buildCountTestDb(initial?: { partnerCount?: number; map?: Record<string, any>; failBatchIndex?: number }) {
  const p: Record<string, any> = { partner_id: 'p1', itemmap_count: initial?.partnerCount ?? 0 };
  const idm: Record<string, any> = {};
  const m = initial?.map ? { ...initial.map } : {};
  let batchCalls = 0;

  const makeDoc = (colName: string, docId: string) => ({
    id: docId,
    get: vi.fn(async () => {
      if (colName === 'EdiPartners') return { exists: true, data: () => p };
      if (colName === 'System_Idempotency_Logs') return { exists: idm[docId] !== undefined, data: () => idm[docId] };
      const key = decodeURIComponent(docId);
      return { exists: m[key] !== undefined, data: () => m[key] };
    }),
    collection: vi.fn((subCol: string) => ({
      doc: vi.fn((subDocId: string) => makeDoc(subCol, subDocId)),
    })),
  });

  return {
    getAll: vi.fn(async (...refs: any[]) => {
      return refs.map((ref) => {
        const key = decodeURIComponent(ref.id);
        const exists = m[key] !== undefined;
        return { id: ref.id, exists, data: () => m[key] };
      });
    }),
    collection: vi.fn((colName: string) => ({
      doc: vi.fn((docId: string) => makeDoc(colName, docId)),
    })),
    runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => {
      const tx = {
        get: vi.fn(async (ref: any) => ref.get()),
        set: vi.fn((ref: any, data: any) => {
          if (ref.id === 'p1') Object.assign(p, data);
          else if (idm[ref.id] !== undefined || String(ref.id).startsWith('edi-itemmap-')) idm[ref.id] = data;
          else m[decodeURIComponent(ref.id)] = data;
        }),
        update: vi.fn((ref: any, data: any) => {
          if (ref.id === 'p1') {
            if (typeof data.itemmap_count === 'number') p.itemmap_count = data.itemmap_count;
            Object.assign(p, data);
          } else if (idm[ref.id]) {
            Object.assign(idm[ref.id], data);
          } else {
            const key = decodeURIComponent(ref.id);
            if (m[key]) Object.assign(m[key], data);
          }
        }),
        delete: vi.fn((ref: any) => {
          delete m[decodeURIComponent(ref.id)];
        }),
      };
      return cb(tx);
    }),
    batch: vi.fn(() => {
      const ops: Array<() => void> = [];
      const currentBatch = batchCalls++;
      return {
        set: vi.fn((ref: any, data: any) => {
          ops.push(() => { m[decodeURIComponent(ref.id)] = data; });
        }),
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
          if (initial?.failBatchIndex === currentBatch) throw new Error('FAIL_BATCH');
          for (const op of ops) op();
        }),
      };
    }),
    store: { p, idm, m },
  };
}

describe('itemMapImport.count.test: E-4c-2 itemmap_count aggregation & limits', () => {
  const actor = { uid: 'u1', userData: { company_code: 'COMP_A', role: 'admin' } };

  it('1. 빈 표에 1,000줄 가져오기 -> itemmap_count 1,000', async () => {
    const db = buildCountTestDb({ partnerCount: 0 });
    const rows = Array.from({ length: 1000 }, (_, i) => [`P_${i}`, 'CODE_OK'] as [string, string]);
    const buf = await createXlsx(rows);

    const res = await commitImport(db, actor, 'p1', buf, 'key_1000', 1000);
    expect(res.status).toBe(200);
    expect(db.store.p.itemmap_count).toBe(1000);
    expect(Object.keys(db.store.m).length).toBe(1000);
  });

  it('2. 기존 4,500 + 새 600 -> 409 ITEMMAP_LIMIT, 쓰기 0', async () => {
    const existingMap: Record<string, any> = {};
    for (let i = 0; i < 4500; i++) existingMap[`OLD_${i}`] = { partner_sku: `OLD_${i}` };
    const db = buildCountTestDb({ partnerCount: 4500, map: existingMap });

    const rows = Array.from({ length: 600 }, (_, i) => [`NEW_${i}`, 'CODE_OK'] as [string, string]);
    const buf = await createXlsx(rows);

    await expect(commitImport(db, actor, 'p1', buf, 'key_over', 1000)).rejects.toThrow('ITEMMAP_LIMIT');
    expect(db.store.p.itemmap_count).toBe(4500);
    expect(Object.keys(db.store.m).length).toBe(4500);
  });

  it('3. 600 중 200 은 기존 줄(UPDATE) -> 증가 400 (4,500 -> 4,900)', async () => {
    const existingMap: Record<string, any> = {};
    for (let i = 0; i < 4500; i++) existingMap[`OLD_${i}`] = { partner_sku: `OLD_${i}` };
    const db = buildCountTestDb({ partnerCount: 4500, map: existingMap });

    const rows: Array<[string, string]> = [];
    for (let i = 0; i < 200; i++) rows.push([`OLD_${i}`, 'CODE_OK']);
    for (let i = 0; i < 400; i++) rows.push([`BRAND_NEW_${i}`, 'CODE_OK']);
    const buf = await createXlsx(rows);

    const res = await commitImport(db, actor, 'p1', buf, 'key_mix', 1000);
    expect(res.status).toBe(200);
    expect(db.store.p.itemmap_count).toBe(4900);
    expect(Object.keys(db.store.m).length).toBe(4900);
  });

  it('4. 중간 배치 실패 뒤 같은 키 재개 -> 최종 itemmap_count 가 실제 줄 수와 같음 (이중 증가 0)', async () => {
    const rows = Array.from({ length: 1000 }, (_, i) => [`P_${i}`, 'CODE_OK'] as [string, string]);
    const buf = await createXlsx(rows);
    const db = buildCountTestDb({ partnerCount: 0, failBatchIndex: 1 });

    await expect(commitImport(db, actor, 'p1', buf, 'key_retry', 1000)).rejects.toThrow('FAIL_BATCH');
    expect(db.store.p.itemmap_count).toBe(400);
    expect(Object.keys(db.store.m).length).toBe(400);

    const res = await commitImport(db, actor, 'p1', buf, 'key_retry', 1000 + 130_000);
    expect(res.status).toBe(200);
    expect(db.store.p.itemmap_count).toBe(1000);
    expect(Object.keys(db.store.m).length).toBe(1000);
  });

  it('5. 한 줄 저장·삭제와 가져오기를 섞어도 개수 일치', async () => {
    const db = buildCountTestDb({ partnerCount: 0 });

    await putItemMapLine(db, actor, 'p1', 'SKU_1', { item_id: 'it_ok' }, 1000);
    expect(db.store.p.itemmap_count).toBe(1);
    expect(Object.keys(db.store.m).length).toBe(1);

    const buf = await createXlsx([
      ['SKU_1', 'CODE_OK'],
      ['SKU_2', 'CODE_OK'],
    ]);
    await commitImport(db, actor, 'p1', buf, 'key_single_mix', 2000);
    expect(db.store.p.itemmap_count).toBe(2);
    expect(Object.keys(db.store.m).length).toBe(2);

    await deleteItemMapLine(db, actor, 'p1', 'SKU_1', 3000);
    expect(db.store.p.itemmap_count).toBe(1);
    expect(Object.keys(db.store.m).length).toBe(1);
    expect(db.store.m['SKU_2']).toBeDefined();
    expect(db.store.m['SKU_1']).toBeUndefined();
  });
});
