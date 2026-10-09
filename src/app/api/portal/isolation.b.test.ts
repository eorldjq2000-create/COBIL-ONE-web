import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { encodeCursor } from '@/lib/portal/portalQuery';

const mocks = vi.hoisted(() => ({
  verifyFirebaseIdToken: vi.fn(),
  getAdminDb: vi.fn(),
  verifyUser: vi.fn(),
}));

vi.mock('@/lib/verify-firebase-token', () => ({ verifyFirebaseIdToken: mocks.verifyFirebaseIdToken }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/api-auth', async (orig) => ({ ...(await orig<any>()), verifyUser: mocks.verifyUser }));

import { GET as getDeliveryNote } from './shipments/[id]/delivery-note/route';
import { GET as getShipments } from './shipments/route';
import { GET as getInvoices } from './invoices/route';
import { GET as getLedger } from './ledger/route';
import { GET as getInternalReceivables } from '@/app/api/sales/receivables/route';

describe('shipments/[id]/delivery-note and portal isolation b (§9-A A-1, A-4)', () => {
  let dbReads: string[];
  let logWrites: Array<{ colPath: string; data: any }>;
  let store: Map<string, any>;
  let failLogs = false;

  const req = (url: string) => new NextRequest(url, { headers: { Authorization: 'Bearer token' } });

  beforeEach(() => {
    vi.clearAllMocks();
    dbReads = [];
    logWrites = [];
    store = new Map();
    failLogs = false;

    store.set('PortalUsers/u-c1-x', {
      company_code: 'C1', client_id: 'X', client_name: 'Client X',
      name: 'Manager X', email: 'x@example.com', status: 'ACTIVE', session_version: 1,
    });
    store.set('Companies/C1', {
      company_name: 'Corp C1', status: 'ACTIVE',
      document_profile: { company_name: 'Corp C1 Profile', biz_no: '111-22-33333' },
      portal_settings: { show_ledger: true },
    });
    store.set('Companies/C1/Clients/X', { client_name: 'Client X', status: 'ACTIVE', is_deleted: false });
    store.set('Companies/C1/Clients/Y', { client_name: 'Client Y', status: 'ACTIVE', is_deleted: false });
    store.set('Companies/C2', { company_name: 'Corp C2', status: 'ACTIVE' });
    store.set('system_config/maintenance', { is_active: false });

    store.set('Companies/C1/Shipments/SH-X-1', {
      id: 'SH-X-1', client_id: 'X', shipment_no: 'SH-NO-X1', status: 'SHIPPED',
      carrier_name: 'CJ대한통운', tracking_number: '1234567890', created_at: '2026-10-09T00:00:00.000Z', items: [{ item_name: '품목1', qty: 2, unit_price: 1000 }],
    });
    store.set('Companies/C1/Shipments/SH-Y-1', { id: 'SH-Y-1', client_id: 'Y', shipment_no: 'SH-Y', status: 'SHIPPED', created_at: '2026-10-09T00:00:00.000Z', items: [] });
    store.set('Companies/C2/Shipments/SH-C2-NON', { id: 'SH-C2-NON', client_id: 'X', shipment_no: 'SH-C2', status: 'SHIPPED', created_at: '2026-10-09T00:00:00.000Z' });
    store.set('Companies/C1/TaxInvoices/INV-X-1', { id: 'INV-X-1', client_id: 'X', type: '매출', supply_amount: 1000, tax_amount: 100, total: 1100, status: '발행', app_no: 'APP-1', created_at: '2026-10-09T00:00:00.000Z' });
    store.set('Companies/C1/TaxInvoices/INV-Y-1', { id: 'INV-Y-1', client_id: 'Y', type: '매출', supply_amount: 5000, tax_amount: 500, total: 5500, status: '발행', app_no: 'APP-Y', created_at: '2026-10-09T00:00:00.000Z' });
    store.set('Companies/C2/TaxInvoices/INV-C2-NON', { id: 'INV-C2-NON', client_id: 'X', type: '매출', created_at: '2026-10-09T00:00:00.000Z' });
    store.set('Companies/C1/clientReceivables/REC-X-1', { id: 'REC-X-1', client_id: 'X', type: 'SALE', amount: 1000, occurred_at: '2026-10-05' });
    store.set('Companies/C1/clientReceivables/REC-X-2', { id: 'REC-X-2', client_id: 'X', type: 'COLLECTION', amount: 400, occurred_at: '2026-10-08' });
    store.set('Companies/C1/clientReceivables/REC-Y-1', { id: 'REC-Y-1', client_id: 'Y', type: 'SALE', amount: 8888, occurred_at: '2026-10-07' });

    mocks.verifyFirebaseIdToken.mockResolvedValue({
      uid: 'u-c1-x', email: 'x@example.com', portal: true, sv: 1, firebase: { sign_in_provider: 'custom' },
    });

    const createDocMock = (fullPath: string) => ({
      id: fullPath.split('/').pop() || '',
      get: vi.fn(async () => {
        dbReads.push(fullPath);
        const data = store.get(fullPath);
        return { exists: data !== undefined, id: fullPath.split('/').pop() || '', data: () => data, ref: createDocMock(fullPath) };
      }),
      collection: (subCol: string) => createColMock(`${fullPath}/${subCol}`),
    });

    const createColMock = (colPath: string): any => {
      const getMatching = (p: string) => Array.from(store.entries())
        .filter(([k]) => k.slice(0, k.lastIndexOf('/')) === p)
        .map(([k, v]) => ({ id: k.split('/').pop(), data: () => v }));

      const chain: any = {
        where: vi.fn(() => chain), orderBy: vi.fn(() => chain), startAfter: vi.fn(() => chain), limit: vi.fn(() => chain),
        add: vi.fn(async (data: any) => {
          if (failLogs) throw new Error('Log write failure');
          logWrites.push({ colPath, data });
          return { id: 'log-id' };
        }),
        doc: (id: string) => createDocMock(`${colPath}/${id}`),
        get: vi.fn(async () => {
          dbReads.push(colPath);
          return { docs: getMatching(colPath) };
        }),
      };
      return chain;
    };

    mocks.getAdminDb.mockReturnValue({ collection: (col: string) => createColMock(col) });
  });

  it('1. delivery-note 본인 200·기록 1 / Y 403 / C2 403·접근 0 / 없는 ID 403 / 로그실패 500', async () => {
    const resX = await getDeliveryNote(req('http://localhost/api/portal/shipments/SH-X-1/delivery-note'), { params: { id: 'SH-X-1' } });
    expect(resX.status).toBe(200);
    expect(logWrites.filter(w => w.data.action === 'DOWNLOAD_DELIVERY_NOTE')).toHaveLength(1);

    const resY = await getDeliveryNote(req('http://localhost/api/portal/shipments/SH-Y-1/delivery-note'), { params: { id: 'SH-Y-1' } });
    expect(resY.status).toBe(403);
    expect(await resY.json()).toEqual({ error: 'PORTAL_FORBIDDEN', code: 'PORTAL_FORBIDDEN' });
    expect(logWrites.filter(w => w.data.action === 'DOWNLOAD_DELIVERY_NOTE')).toHaveLength(1);

    const resC2 = await getDeliveryNote(req('http://localhost/api/portal/shipments/SH-C2-NON/delivery-note'), { params: { id: 'SH-C2-NON' } });
    expect(resC2.status).toBe(403);
    expect(dbReads.filter(p => p.startsWith('Companies/C2'))).toHaveLength(0);

    const resNone = await getDeliveryNote(req('http://localhost/api/portal/shipments/NON-EXISTENT/delivery-note'), { params: { id: 'NON-EXISTENT' } });
    expect(resNone.status).toBe(403);
    expect(logWrites.filter(w => w.data.action === 'DOWNLOAD_DELIVERY_NOTE')).toHaveLength(1);

    failLogs = true;
    const resFail = await getDeliveryNote(req('http://localhost/api/portal/shipments/SH-X-1/delivery-note'), { params: { id: 'SH-X-1' } });
    expect(resFail.status).toBe(500);
  });

  it('2. shipments 및 invoices 커서: Y, C2, 형식오류 400 INVALID_CURSOR', async () => {
    for (const [routeFn, p] of [[getShipments, 'shipments'], [getInvoices, 'invoices']] as const) {
      const curY = encodeCursor({ id: p === 'shipments' ? 'SH-Y-1' : 'INV-Y-1' });
      const resY = await routeFn(req(`http://localhost/api/portal/${p}?cursor=${curY}`));
      expect(resY.status).toBe(400);

      const curC2 = encodeCursor({ id: p === 'shipments' ? 'SH-C2-NON' : 'INV-C2-NON' });
      const resC2 = await routeFn(req(`http://localhost/api/portal/${p}?cursor=${curC2}`));
      expect(resC2.status).toBe(400);
      expect(dbReads.filter(x => x.startsWith('Companies/C2'))).toHaveLength(0);

      const resBad = await routeFn(req(`http://localhost/api/portal/${p}?cursor=bad!cursor`));
      expect(resBad.status).toBe(400);
    }
  });

  it('3. ledger: Y 문서 섞여도 X만 반영, show_ledger false 시 balance/as_of 뿐·기록 0, 366일 초과 400, 로그실패 500', async () => {
    const resLedger = await getLedger(req('http://localhost/api/portal/ledger?from=2026-10-01&to=2026-10-09'));
    expect(resLedger.status).toBe(200);
    const body = await resLedger.json();
    expect(body.balance).toBe(600);
    expect(body.entries).toHaveLength(2);
    expect(logWrites.filter(w => w.data.action === 'VIEW_LEDGER')).toHaveLength(1);

    store.set('Companies/C1', { ...store.get('Companies/C1'), portal_settings: { show_ledger: false } });
    const resHide = await getLedger(req('http://localhost/api/portal/ledger?from=2026-10-01&to=2026-10-09'));
    expect(resHide.status).toBe(200);
    const hideBody = await resHide.json();
    expect(Object.keys(hideBody).sort()).toEqual(['as_of', 'balance']);
    expect(logWrites.filter(w => w.data.action === 'VIEW_LEDGER')).toHaveLength(1);

    const resOver = await getLedger(req('http://localhost/api/portal/ledger?from=2024-01-01&to=2025-01-03'));
    expect(resOver.status).toBe(400);
    expect((await resOver.json()).code).toBe('INVALID_DATE_RANGE');

    store.set('Companies/C1', { ...store.get('Companies/C1'), portal_settings: { show_ledger: true } });
    failLogs = true;
    const resFail = await getLedger(req('http://localhost/api/portal/ledger?from=2026-10-01&to=2026-10-09'));
    expect(resFail.status).toBe(500);
  });

  it('4. 정합: 내부 미수금 API 잔액과 포털 ledger 잔액 일치', async () => {
    mocks.verifyUser.mockResolvedValueOnce({
      status: 200, uid: 'staff-1', userData: { company_code: 'C1', role: 'master', branch: 'HQ' },
    });
    const internalRes = await getInternalReceivables(req('http://localhost/api/sales/receivables?client_id=X'));
    expect(internalRes.status).toBe(200);
    const internalBody = await internalRes.json();
    const clientX = internalBody.clients.find((c: any) => c.client_id === 'X');

    const portalRes = await getLedger(req('http://localhost/api/portal/ledger?from=2026-10-01&to=2026-10-09'));
    const portalBody = await portalRes.json();
    expect(portalBody.balance).toBe(clientX.receivable);
  });

  it('5. PENDING_EMAIL 토큰 시 4개 라우트 모두 403 EMAIL_UNVERIFIED 및 대상 컬렉션 읽기 0', async () => {
    store.set('PortalUsers/u-c1-x', { ...store.get('PortalUsers/u-c1-x'), status: 'PENDING_EMAIL' });
    const targetReadsBefore = dbReads.filter(p => p.includes('Shipments') || p.includes('TaxInvoices') || p.includes('clientReceivables')).length;

    const r1 = await getShipments(req('http://localhost/api/portal/shipments'));
    const r2 = await getDeliveryNote(req('http://localhost/api/portal/shipments/SH-X-1/delivery-note'), { params: { id: 'SH-X-1' } });
    const r3 = await getInvoices(req('http://localhost/api/portal/invoices'));
    const r4 = await getLedger(req('http://localhost/api/portal/ledger'));

    for (const res of [r1, r2, r3, r4]) {
      expect(res.status).toBe(403);
      expect((await res.json()).code).toBe('EMAIL_UNVERIFIED');
    }
    const targetReadsAfter = dbReads.filter(p => p.includes('Shipments') || p.includes('TaxInvoices') || p.includes('clientReceivables')).length;
    expect(targetReadsAfter - targetReadsBefore).toBe(0);
  });
});
