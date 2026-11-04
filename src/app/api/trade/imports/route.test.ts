import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from './route';
import { GET as GET_ONE, PATCH } from './[id]/route';
import { POST as POST_CUSTOMS } from './[id]/customs/route';
import { POST as POST_COSTS } from './[id]/costs/route';
import { POST as POST_RECEIVE } from './[id]/receive/route';
import { POST as POST_SETTLE } from './[id]/settle/route';

const mockShipment = {
  id: 'imp-1',
  shipment_no: 'IM-261104-1001',
  status: 'ORDERED',
  supplier_id: 'SUPP-1',
  supplier_name: 'ACME',
  currency: 'USD',
  fx_rate_at_po: 1380,
  lines: [{ item_id: 'IT1', item_name: '센서A', qty: 1000, unit_price_foreign: 10, amount_foreign: 10000 }],
  costs: [],
};

vi.mock('@/lib/api-auth', () => ({
  verifyUser: vi.fn(async () => ({
    uid: 'u-1',
    userData: { company_code: 'test-co', role: 'admin' },
  })),
}));

vi.mock('@/utils/permissions', () => ({
  checkWritePermission: vi.fn(async () => true),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({})),
}));

vi.mock('@/services/trade/imports/importShipmentCrud', () => ({
  createImportShipment: vi.fn(async () => mockShipment),
  listImportShipments: vi.fn(async () => [mockShipment]),
  getImportShipment: vi.fn(async (_cc, id) => (id === 'imp-1' ? mockShipment : null)),
  updateShipmentDetails: vi.fn(async (_cc, _id, patch) => ({ ...mockShipment, ...patch })),
}));

vi.mock('@/services/trade/imports/importCustomsService', () => ({
  recordCustomsDeclaration: vi.fn(async (_cc, _id, customs) => ({
    ...mockShipment,
    status: 'CLEARED',
    customs,
  })),
}));

vi.mock('@/services/trade/imports/importCostsService', () => ({
  recordImportCosts: vi.fn(async (_cc, _id, costs, method) => ({
    ...mockShipment,
    costs,
    allocation_method: method || 'VALUE',
  })),
}));

vi.mock('@/services/trade/imports/importReceiveService', () => ({
  receiveImportShipment: vi.fn(async () => ({
    ...mockShipment,
    status: 'RECEIVED',
    received_at: '2026-11-04',
  })),
}));

vi.mock('@/services/trade/imports/importSettleService', () => ({
  settleImportPayment: vi.fn(async () => ({
    shipment: { ...mockShipment, status: 'CLOSED' },
    journal_entry_id: 'j-1',
    fx_settlement: { fx_type: 'FX_LOSS', fx_diff_krw: -150000 },
  })),
}));

describe('Imports API Routes Test', () => {
  const req = (url: string, method = 'GET', body?: any) =>
    new NextRequest(`http://localhost${url}`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });

  it('GET /api/trade/imports returns list', async () => {
    const res = await GET(req('/api/trade/imports'));
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.list).toHaveLength(1);
  });

  it('POST /api/trade/imports creates shipment', async () => {
    const res = await POST(
      req('/api/trade/imports', 'POST', {
        supplier_id: 'SUPP-1',
        supplier_name: 'ACME',
        fx_rate_at_po: 1380,
        lines: [{ item_id: 'IT1', item_name: '센서A', qty: 1000, unit_price_foreign: 10 }],
      })
    );
    const json = await res.json();
    expect(res.status).toBe(201);
    expect(json.shipment.id).toBe('imp-1');
  });

  it('GET /api/trade/imports/[id] returns detail or 404', async () => {
    const res = await GET_ONE(req('/api/trade/imports/imp-1'), { params: Promise.resolve({ id: 'imp-1' }) });
    expect(res.status).toBe(200);

    const res404 = await GET_ONE(req('/api/trade/imports/none'), { params: Promise.resolve({ id: 'none' }) });
    expect(res404.status).toBe(404);
  });

  it('PATCH /api/trade/imports/[id] updates details', async () => {
    const res = await PATCH(req('/api/trade/imports/imp-1', 'PATCH', { bl_no: 'MSKU999' }), {
      params: Promise.resolve({ id: 'imp-1' }),
    });
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.shipment.bl_no).toBe('MSKU999');
  });

  it('POST /api/trade/imports/[id]/customs records customs', async () => {
    const res = await POST_CUSTOMS(
      req('/api/trade/imports/imp-1/customs', 'POST', {
        declaration_no: '12345-26-100001U',
        cleared_at: '2026-11-04',
        duty: 100000,
        vat: 50000,
        fee: 10000,
      }),
      { params: Promise.resolve({ id: 'imp-1' }) }
    );
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.shipment.status).toBe('CLEARED');
  });

  it('POST /api/trade/imports/[id]/costs records extra costs', async () => {
    const res = await POST_COSTS(
      req('/api/trade/imports/imp-1/costs', 'POST', {
        costs: [{ type: 'FREIGHT', amount_krw: 420000 }],
        allocation_method: 'VALUE',
      }),
      { params: Promise.resolve({ id: 'imp-1' }) }
    );
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.shipment.costs).toHaveLength(1);
  });

  it('POST /api/trade/imports/[id]/receive performs inbound stock receipt', async () => {
    const res = await POST_RECEIVE(
      req('/api/trade/imports/imp-1/receive', 'POST', { received_date: '2026-11-04' }),
      { params: Promise.resolve({ id: 'imp-1' }) }
    );
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.shipment.status).toBe('RECEIVED');
  });

  it('POST /api/trade/imports/[id]/settle performs FX settlement', async () => {
    const res = await POST_SETTLE(
      req('/api/trade/imports/imp-1/settle', 'POST', {
        settlement_rate: 1395,
        settled_date: '2026-11-04',
      }),
      { params: Promise.resolve({ id: 'imp-1' }) }
    );
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.journal_entry_id).toBe('j-1');
  });
});
