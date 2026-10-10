import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { createLotReadDb } from '@/lib/inventory/lots/lotReadTestDb';

const mockVerifyUser = vi.fn();
vi.mock('@/lib/api-auth', () => ({
  verifyUser: (...args: any[]) => mockVerifyUser(...args),
}));

const mockCheckViewPermission = vi.fn();
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: (...args: any[]) => mockCheckViewPermission(...args),
}));

let currentDb: any = null;
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => currentDb,
}));

import { GET } from './[lotId]/route';

describe('GET /api/inventory/lots/[lotId] sales masking', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const seed = {
    'Companies/CC': { branch_isolation: false },
    'Companies/CC/InventoryLots/LOT_TRACK': {
      lot_number: 'LOT-999',
      warehouse_id: 'WH1',
      inventory_item_id: 'ITEM1',
      lot_scheme: 'V2',
      received_at: 1000,
    },
    'Companies/CC/LotMovements/MOV_OUT': {
      lot_id: 'LOT_TRACK',
      type: 'OUT',
      qty: 20,
      client_id: 'CLIENT_SECRET_9876',
      client_name: '삼성물산',
      at: 1500,
    },
    'Companies/CC/LotMovements/MOV_UNASSIGNED': {
      warehouse_id: 'WH1',
      inventory_item_id: 'ITEM1',
      type: 'OUT_UNASSIGNED',
      unresolved: true,
      qty: 5,
      client_id: 'CLIENT_SECRET_9876',
      client_name: '삼성물산',
      at: 1600,
    },
  };

  it('S 없는 V 사용자: timeline·clients·possible_unassigned 전부 가림', async () => {
    currentDb = createLotReadDb(seed).db;
    mockVerifyUser.mockResolvedValue({
      uid: 'u_warehouse_only',
      userData: { company_code: 'CC', role: 'member' },
    });
    mockCheckViewPermission.mockImplementation(
      async (_uid: string, _cc: string, key: string) => {
        if (key === 'canViewWarehouse') return true;
        if (key === 'canViewSales') return false;
        return false;
      }
    );

    const res = await GET(
      new NextRequest('http://localhost/api/inventory/lots/LOT_TRACK'),
      { params: Promise.resolve({ lotId: 'LOT_TRACK' }) }
    );
    expect(res.status).toBe(200);
    const bodyText = await res.text();

    // 실제 ID와 실제 이름이 응답 어디에도 없어야 함
    expect(bodyText).not.toContain('CLIENT_SECRET_9876');
    expect(bodyText).not.toContain('삼성물산');
    expect(bodyText).toContain('거래처 ●●●(…9876)');

    const data = JSON.parse(bodyText);
    expect(data.can_view_clients).toBe(false);
    expect('client_id' in data.timeline[0]).toBe(false);
    expect('client_id' in data.clients[0]).toBe(false);
    expect('client_id' in data.possible_unassigned[0]).toBe(false);
  });

  it('S 있는 사용자 및 master: 실제 ID와 이름 유지', async () => {
    currentDb = createLotReadDb(seed).db;
    mockVerifyUser.mockResolvedValue({
      uid: 'u_master',
      userData: { company_code: 'CC', role: 'master' },
    });
    mockCheckViewPermission.mockResolvedValue(true);

    const res = await GET(
      new NextRequest('http://localhost/api/inventory/lots/LOT_TRACK'),
      { params: Promise.resolve({ lotId: 'LOT_TRACK' }) }
    );
    expect(res.status).toBe(200);
    const bodyText = await res.text();

    expect(bodyText).toContain('CLIENT_SECRET_9876');
    expect(bodyText).toContain('삼성물산');

    const data = JSON.parse(bodyText);
    expect(data.can_view_clients).toBe(true);
    expect(data.timeline[0].client_id).toBe('CLIENT_SECRET_9876');
    expect(data.timeline[0].client_name).toBe('삼성물산');
    expect(data.clients[0].client_id).toBe('CLIENT_SECRET_9876');
    expect(data.clients[0].client_name).toBe('삼성물산');
  });
});
