import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { NextRequest } from 'next/server';

const {
  mockVerifyUser,
  mockDocSet,
  mockDocUpdate,
  mockCreateOrder,
  mockDbInstance,
} = vi.hoisted(() => {
  const mockDocSet = vi.fn().mockResolvedValue(undefined);
  const mockDocUpdate = vi.fn().mockResolvedValue(undefined);
  const mockVerifyUser = vi.fn();
  const mockCreateOrder = vi.fn();

  const mockDocRef = {
    set: mockDocSet,
    update: mockDocUpdate,
    get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }),
    collection: vi.fn(),
  };
  mockDocRef.collection.mockReturnValue({
    doc: vi.fn().mockReturnValue(mockDocRef),
    where: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ docs: [] }) }),
    orderBy: vi.fn().mockReturnValue({ limit: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ docs: [] }) }) }),
  });

  const mockDbInstance = { collection: vi.fn().mockReturnValue({ doc: vi.fn().mockReturnValue(mockDocRef) }) };
  return { mockVerifyUser, mockDocSet, mockDocUpdate, mockCreateOrder, mockDbInstance };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mockVerifyUser }));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => mockDbInstance,
  adminDb: mockDbInstance,
  getAdminApp: vi.fn(),
  getBackupBucket: vi.fn().mockReturnValue({ file: vi.fn().mockReturnValue({ getSignedUrl: vi.fn().mockResolvedValue(['https://signed.url/backup']) }) }),
}));
vi.mock('@/lib/backup/exportCompanyData', () => ({
  exportCompanyData: vi.fn().mockResolvedValue({ countsByCollection: { Companies: 1 }, totalCount: 1, totalBytes: 100, filePath: 'backups/COMP_A/bk.ndjson' }),
}));
vi.mock('@/services/sales.service', () => ({ SalesService: { createOrder: mockCreateOrder } }));

import { POST as postSalesOrders } from '@/app/api/trade/sales-orders/route';
import { POST as postSettingsBackups } from '@/app/api/settings/backups/route';

describe('SEC-AUTH-5: Sales, SCM, Settings, System, Trade Auth Wiring Assertions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const targetRoutes = [
    'src/app/api/analytics/overview/route.ts',
    'src/app/api/sales/orders/approve/route.ts',
    'src/app/api/scm/route.ts',
    'src/app/api/settings/auto-report/route.ts',
    'src/app/api/settings/backups/route.ts',
    'src/app/api/settings/dashboard/route.ts',
    'src/app/api/settings/subscription/cancel-downgrade/route.ts',
    'src/app/api/system/dlq/resolve/route.ts',
    'src/app/api/system/feature-toggles/route.ts',
    'src/app/api/trade/collections/route.ts',
    'src/app/api/trade/production-orders/route.ts',
    'src/app/api/trade/route.ts',
    'src/app/api/trade/sales-orders/route.ts',
  ];

  it('verifies all target routes import verifyUser and have 0 verify-firebase-token references', () => {
    for (const relPath of targetRoutes) {
      const fullPath = path.resolve(process.cwd(), relPath);
      expect(fs.existsSync(fullPath), `${relPath} 파일이 존재해야 합니다`).toBe(true);

      const content = fs.readFileSync(fullPath, 'utf-8');
      expect(content, `${relPath}에 verifyUser 사용이 포함되어야 합니다`).toContain('verifyUser');
      expect(content, `${relPath}에 verify-firebase-token이 남아있지 않아야 합니다`).not.toContain('verify-firebase-token');
      expect(content, `${relPath}에 verifyFirebaseIdToken이 남아있지 않아야 합니다`).not.toContain('verifyFirebaseIdToken');
    }
  });

  describe('Sample 1: trade/sales-orders route gate behavior', () => {
    it('returns 403 and performs 0 firestore/order writes when user is blocked', async () => {
      mockVerifyUser.mockResolvedValue({ error: 'ACCOUNT_BLOCKED', status: 403 });

      const req = new NextRequest('http://localhost:3000/api/trade/sales-orders', {
        method: 'POST',
        headers: { Authorization: 'Bearer blocked-token' },
        body: JSON.stringify({
          idempotency_key: '123e4567-e89b-12d3-a456-426614174000',
          client_id: 'client-1',
          client_name: 'Acme Corp',
          branch_id: 'BR-01',
          delivery_date: '2026-08-30',
          items: [{ item_id: 'ITEM-1', item_name: 'Item 1', quantity: 10, price: 1000 }],
        }),
      });

      const res = await postSalesOrders(req);
      expect(res.status).toBe(403);
      expect(mockCreateOrder).not.toHaveBeenCalled();
      expect(mockDocSet).not.toHaveBeenCalled();
    });

    it('returns 200 and calls createOrder when user is authenticated normally', async () => {
      mockVerifyUser.mockResolvedValue({
        uid: 'user_sales_1',
        userData: { company_code: 'COMP_A', role: 'master' },
        status: 200,
      });
      mockCreateOrder.mockResolvedValue('SO-2026-9999');

      const req = new NextRequest('http://localhost:3000/api/trade/sales-orders', {
        method: 'POST',
        headers: { Authorization: 'Bearer valid-token' },
        body: JSON.stringify({
          idempotency_key: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
          client_id: 'client-1',
          client_name: 'Acme Corp',
          branch_id: 'BR-01',
          delivery_date: '2026-08-30',
          items: [{ item_id: 'ITEM-1', item_name: 'Item 1', quantity: 5, price: 2000 }],
        }),
      });

      const res = await postSalesOrders(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.orderId).toBe('SO-2026-9999');
      expect(mockCreateOrder).toHaveBeenCalledTimes(1);
    });
  });

  describe('Sample 2: settings/backups route gate behavior', () => {
    it('returns 403 and performs 0 firestore writes when user is blocked', async () => {
      mockVerifyUser.mockResolvedValue({ error: 'ACCOUNT_BLOCKED', status: 403 });

      const req = new NextRequest('http://localhost:3000/api/settings/backups', {
        method: 'POST',
        headers: { Authorization: 'Bearer blocked-token' },
        body: JSON.stringify({}),
      });

      const res = await postSettingsBackups(req);
      expect(res.status).toBe(403);
      expect(mockDocSet).not.toHaveBeenCalled();
      expect(mockDocUpdate).not.toHaveBeenCalled();
    });

    it('returns 200 and writes to Backups when user is authenticated admin/master', async () => {
      mockVerifyUser.mockResolvedValue({
        uid: 'admin_uid_1',
        userData: { company_code: 'COMP_A', role: 'admin', user_name: '관리자' },
        status: 200,
      });

      const req = new NextRequest('http://localhost:3000/api/settings/backups', {
        method: 'POST',
        headers: { Authorization: 'Bearer valid-token' },
        body: JSON.stringify({}),
      });

      const res = await postSettingsBackups(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(mockDocSet).toHaveBeenCalled();
    });
  });
});
