import { beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  mockAdd: vi.fn(),
  mockRunTransaction: vi.fn(),
  mockTransactionUpdate: vi.fn(),
  mockTransactionSet: vi.fn(),
  mockTransactionCreate: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => ({
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn(() => ({
          add: mocks.mockAdd,
        })),
      })),
    })),
  }),
}));

const createRecursiveCollectionMock = (): any => ({
  doc: vi.fn(() => ({
    collection: vi.fn(() => createRecursiveCollectionMock()),
  })),
});

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: {
    runTransaction: mocks.mockRunTransaction,
    collection: vi.fn(() => createRecursiveCollectionMock()),
  },
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'server-timestamp'),
  },
}));

import { POST as postMessengerSend } from '@/app/api/collaboration/messenger/send/route';
import { POST as postInventoryTransactions } from '@/app/api/inventory/transactions/route';

describe('SEC-AUTH-3 authWiring.ops.test: Static file audit and dynamic access gate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const targetRouteFiles = [
    'src/app/api/collaboration/calendar/route.ts',
    'src/app/api/collaboration/messenger/read/route.ts',
    'src/app/api/collaboration/messenger/send/route.ts',
    'src/app/api/collaboration/route.ts',
    'src/app/api/crm/ocr/business-card/route.ts',
    'src/app/api/dashboard/stats/route.ts',
    'src/app/api/inventory/alarms/route.ts',
    'src/app/api/inventory/items/route.ts',
    'src/app/api/inventory/orders/route.ts',
    'src/app/api/inventory/transactions/route.ts',
  ];

  it('verifies all 10 routes import verifyUser and have 0 verify-firebase-token references', () => {
    for (const relPath of targetRouteFiles) {
      const fullPath = path.resolve(process.cwd(), relPath);
      expect(fs.existsSync(fullPath)).toBe(true);

      const content = fs.readFileSync(fullPath, 'utf-8');
      expect(content).toContain('verifyUser');
      expect(content).not.toContain('verify-firebase-token');
      expect(content).not.toContain('verifyFirebaseIdToken');
    }
  });

  describe('collaboration/messenger/send route gate behavior', () => {
    it('returns 403 and performs 0 firestore writes when user is blocked', async () => {
      mocks.verifyUser.mockResolvedValue({ error: 'ACCOUNT_BLOCKED', status: 403 });

      const req = new NextRequest('http://localhost:3000/api/collaboration/messenger/send', {
        method: 'POST',
        headers: { Authorization: 'Bearer blocked-token' },
        body: JSON.stringify({ content: '안녕하세요' }),
      });

      const res = await postMessengerSend(req);
      expect(res.status).toBe(403);
      expect(mocks.mockAdd).not.toHaveBeenCalled();
    });

    it('returns 200 when authenticated user is allowed', async () => {
      mocks.verifyUser.mockResolvedValue({
        uid: 'user_123',
        userData: { company_code: 'COMP_A', user_name: '정상직원' },
        status: 200,
      });
      mocks.mockAdd.mockResolvedValue({ id: 'msg_new' });

      const req = new NextRequest('http://localhost:3000/api/collaboration/messenger/send', {
        method: 'POST',
        headers: { Authorization: 'Bearer valid-token' },
        body: JSON.stringify({ content: '안녕하세요 정상 전송' }),
      });

      const res = await postMessengerSend(req);
      expect(res.status).toBe(200);
      expect(mocks.mockAdd).toHaveBeenCalledTimes(1);
    });
  });

  describe('inventory/transactions route gate behavior', () => {
    it('returns 403 and performs 0 firestore writes when user is blocked', async () => {
      mocks.verifyUser.mockResolvedValue({ error: 'ACCOUNT_BLOCKED', status: 403 });

      const req = new NextRequest('http://localhost:3000/api/inventory/transactions', {
        method: 'POST',
        headers: { Authorization: 'Bearer blocked-token' },
        body: JSON.stringify({
          company_code: 'COMP_A',
          listId: 'list1',
          item: { item_id: 'item1', item_name: '부품1' },
          type: 'IN',
          qty: 5,
          idempotencyKey: 'idemp-123',
        }),
      });

      const res = await postInventoryTransactions(req);
      expect(res.status).toBe(403);
      expect(mocks.mockRunTransaction).not.toHaveBeenCalled();
    });

    it('returns 200 when authenticated user is allowed', async () => {
      mocks.verifyUser.mockResolvedValue({
        uid: 'user_123',
        userData: { company_code: 'COMP_A', user_name: '재고담당자' },
        status: 200,
      });

      mocks.mockRunTransaction.mockImplementation(async (cb: (tx: any) => Promise<any>) => {
        let getCallCount = 0;
        const fakeTx = {
          get: vi.fn().mockImplementation(() => {
            getCallCount++;
            if (getCallCount === 1) {
              return { exists: false };
            }
            return { exists: true, data: () => ({ quantity: 10, safety_stock: 2 }) };
          }),
          update: mocks.mockTransactionUpdate,
          set: mocks.mockTransactionSet,
          create: mocks.mockTransactionCreate,
        };
        return await cb(fakeTx);
      });

      const req = new NextRequest('http://localhost:3000/api/inventory/transactions', {
        method: 'POST',
        headers: { Authorization: 'Bearer valid-token' },
        body: JSON.stringify({
          company_code: 'COMP_A',
          listId: 'list1',
          item: { item_id: 'item1', item_name: '부품1' },
          type: 'IN',
          qty: 5,
          idempotencyKey: 'idemp-123',
        }),
      });

      const res = await postInventoryTransactions(req);
      expect(res.status).toBe(200);
      expect(mocks.mockRunTransaction).toHaveBeenCalledTimes(1);
    });
  });
});
