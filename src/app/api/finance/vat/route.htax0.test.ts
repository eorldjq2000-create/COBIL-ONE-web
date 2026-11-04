import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  checkViewPermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));

import { POST } from './route';

describe('POST /api/finance/vat HTAX-0 tests', () => {
  const store = new Map<string, any>();
  const baseItem = {
    kind: 'PURCHASE',
    doc_type: 'CARD',
    issue_date: '2026-04-10',
    counterparty_name: '테스트상점',
    supply: 10000,
    vat: 1000,
    source: 'EXCEL',
  };

  const createReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/finance/vat', {
      method: 'POST',
      body: JSON.stringify(body),
    });

  beforeEach(() => {
    vi.clearAllMocks();
    store.clear();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_admin',
      userData: { company_code: 'COMP-A', role: 'admin' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((colPath: string) => ({
        doc: vi.fn((docId: string) => ({
          create: vi.fn(async (data: any) => {
            const key = `${colPath}/${docId}`;
            if (store.has(key)) {
              const err: any = new Error(`ALREADY_EXISTS: ${key}`);
              err.code = 6;
              throw err;
            }
            store.set(key, data);
          }),
        })),
      })),
    });
  });

  it('rejects without canWriteFinance permission (403)', async () => {
    mocks.checkWritePermission.mockResolvedValue(false);
    const res = await POST(createReq({ action: 'SAVE_ITEMS', items: [baseItem] }));
    expect(res.status).toBe(403);
  });

  it('rejects unknown key in items with 400 (.strict())', async () => {
    const invalidItem = { ...baseItem, extraField: 'not_allowed' };
    const res = await POST(createReq({ action: 'SAVE_ITEMS', items: [invalidItem] }));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('입력 데이터 검증 실패');
  });

  it('rejects unknown key in body with 400', async () => {
    const res = await POST(createReq({ action: 'SAVE_ITEMS', items: [baseItem], rogueKey: 123 }));
    expect(res.status).toBe(400);
  });

  it('rejects 2,001 items with 400', async () => {
    const items = Array.from({ length: 2001 }, () => ({ ...baseItem }));
    const res = await POST(createReq({ action: 'SAVE_ITEMS', items }));
    expect(res.status).toBe(400);
  });

  it('inserts 2 identical rows in the same file via seq distinction (2건)', async () => {
    const identicalRows = [{ ...baseItem }, { ...baseItem }];
    const res = await POST(createReq({ action: 'SAVE_ITEMS', items: identicalRows }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.inserted).toBe(2);
    expect(json.duplicates).toBe(0);
    expect(json.count).toBe(2);
    expect(store.size).toBe(2);
  });

  it('skips existing documents when uploading the same file twice (inserted 0)', async () => {
    const fileItems = [{ ...baseItem }, { ...baseItem, supply: 20000, vat: 2000 }];

    // First upload
    const res1 = await POST(createReq({ action: 'SAVE_ITEMS', items: fileItems }));
    expect(res1.status).toBe(200);
    const json1 = await res1.json();
    expect(json1.inserted).toBe(2);
    expect(json1.duplicates).toBe(0);
    expect(json1.count).toBe(2);

    // Second upload of identical file
    const res2 = await POST(createReq({ action: 'SAVE_ITEMS', items: fileItems }));
    expect(res2.status).toBe(200);
    const json2 = await res2.json();
    expect(json2.inserted).toBe(0);
    expect(json2.duplicates).toBe(2);
    expect(json2.count).toBe(0);
  });

  it('deduplicates tax invoices by approval_no across uploads and within file', async () => {
    const taxInvoice = {
      kind: 'SALES',
      doc_type: 'TAX_INVOICE',
      approval_no: '20260401-41000000-99999999',
      issue_date: '2026-04-01',
      counterparty_biz_no: '1234567890',
      counterparty_name: '원청사',
      supply: 500000,
      vat: 50000,
      source: 'EXCEL',
    };

    // 2 rows with same approval_no in same file: 1 inserted, 1 duplicate
    const res1 = await POST(createReq({ action: 'SAVE_ITEMS', items: [taxInvoice, taxInvoice] }));
    expect(res1.status).toBe(200);
    const json1 = await res1.json();
    expect(json1.inserted).toBe(1);
    expect(json1.duplicates).toBe(1);
    expect(json1.count).toBe(1);

    // Re-upload: 1 duplicate
    const res2 = await POST(createReq({ action: 'SAVE_ITEMS', items: [taxInvoice] }));
    const json2 = await res2.json();
    expect(json2.inserted).toBe(0);
    expect(json2.duplicates).toBe(1);
    expect(json2.count).toBe(0);
  });
});
