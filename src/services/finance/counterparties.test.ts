import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  listCounterparties,
  createCounterparty,
  updateCounterparty,
} from './counterparties';
import type { Firestore } from 'firebase-admin/firestore';
import { POST } from '@/app/api/finance/counterparties/route';
import { NextRequest } from 'next/server';

vi.mock('@/lib/api-auth', () => ({
  verifyUser: vi.fn(),
}));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: vi.fn(),
  checkWritePermission: vi.fn(),
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(),
}));

import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions/serverPermissions';
import { getAdminDb } from '@/lib/firebase-admin';

function createMockFirestore(initialDocs: Record<string, Record<string, unknown>> = {}) {
  const store = new Map<string, Record<string, unknown>>();
  for (const [k, v] of Object.entries(initialDocs)) store.set(k, { ...v });
  const setCalls: { path: string; data: unknown }[] = [];
  const updateCalls: { path: string; data: unknown }[] = [];

  const mockDb = {
    _store: store, _setCalls: setCalls, _updateCalls: updateCalls,
    collection: (col: string) => ({
      doc: (docId: string) => ({
        collection: (subCol: string) => ({
          doc: (subId?: string) => {
            const id = subId || `auto_${Math.random().toString(36).slice(2, 8)}`;
            const path = `${col}/${docId}/${subCol}/${id}`;
            return {
              id, path,
              get: async () => ({
                id, exists: store.has(path),
                data: () => store.get(path) ? { ...store.get(path) } : undefined,
              }),
              set: async (d: Record<string, unknown>) => { setCalls.push({ path, data: d }); store.set(path, { ...d }); },
              update: async (d: Record<string, unknown>) => {
                updateCalls.push({ path, data: d });
                store.set(path, { ...(store.get(path) || {}), ...d });
              },
            };
          },
          get: async () => {
            const prefix = `${col}/${docId}/${subCol}/`;
            const docs = Array.from(store.entries())
              .filter(([k]) => k.startsWith(prefix) && !k.slice(prefix.length).includes('/'))
              .map(([k, val]) => ({ id: k.slice(prefix.length), data: () => ({ ...val }) }));
            return { empty: docs.length === 0, docs };
          },
          where: (f: string, op: string, val: unknown) => ({
            get: async () => {
              const prefix = `${col}/${docId}/${subCol}/`;
              const docs = Array.from(store.entries())
                .filter(([k, d]) => k.startsWith(prefix) && !k.slice(prefix.length).includes('/') && d[f] === val)
                .map(([k, val]) => ({ id: k.slice(prefix.length), data: () => ({ ...val }) }));
              return { empty: docs.length === 0, docs };
            },
          }),
        }),
      }),
    }),
  };
  return mockDb;
}

describe('counterparties service & API', () => {
  const cc = 'COMP_TEST';
  const otherCc = 'COMP_OTHER';
  const uid = 'user_test_1';
  let mockDb: ReturnType<typeof createMockFirestore>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockDb = createMockFirestore({
      [`Companies/${cc}/Clients/c_1`]: {
        client_name: '가나상사', contact: '010-1111-2222', email: 'gana@test.com',
        business_number: '123-45-67890', credit_limit: 0, company_code: cc,
      },
      [`Companies/${cc}/Clients/c_2`]: {
        client_name: '다라물산', contact: '010-3333-4444', email: 'dara@test.com',
        business_number: '234-56-78901', credit_limit: 0, company_code: cc,
      },
      [`Companies/${otherCc}/Clients/c_other`]: {
        client_name: '다른회사거래처', company_code: otherCc, credit_limit: 0,
      },
    });
    vi.mocked(getAdminDb).mockReturnValue(mockDb as unknown as Firestore);
  });

  it('검색: 이름 접두(prefix) 검색이 동작한다', async () => {
    const res = await listCounterparties(mockDb as unknown as Firestore, cc, { q: '가나' });
    expect(res.items.length).toBe(1);
    expect(res.items[0].client_name).toBe('가나상사');
  });

  it('커서: 50건 초과 시 cursor 페이징이 올바르게 동작한다', async () => {
    for (let i = 10; i <= 70; i++) {
      mockDb._store.set(`Companies/${cc}/Clients/c_${i}`, {
        client_name: `거래처_${i}`, company_code: cc, credit_limit: 0,
      });
    }
    const page1 = await listCounterparties(mockDb as unknown as Firestore, cc, { limit: 50 });
    expect(page1.items.length).toBe(50);
    expect(page1.has_more).toBe(true);

    const page2 = await listCounterparties(mockDb as unknown as Firestore, cc, {
      cursor: page1.next_cursor!, limit: 50,
    });
    expect(page2.items.length).toBeGreaterThan(0);
    expect(page2.items[0].id).not.toBe(page1.items[0].id);
  });

  it('중복 이름 409: 중복 거래처명 등록 시 409 및 쓰기 0회', async () => {
    await expect(
      createCounterparty(mockDb as unknown as Firestore, cc, uid, { client_name: '가나상사' })
    ).rejects.toMatchObject({ status: 409, code: 'DUPLICATE_CLIENT_NAME' });
    expect(mockDb._setCalls.length).toBe(0);
    expect(mockDb._updateCalls.length).toBe(0);
  });

  it('다른 회사 격리: 타 회사 거래처 수정 시도 시 404 및 쓰기 0회', async () => {
    await expect(
      updateCounterparty(mockDb as unknown as Firestore, cc, uid, 'c_other', { contact: '010-0000-0000' })
    ).rejects.toMatchObject({ status: 404, code: 'CLIENT_NOT_FOUND' });
    expect(mockDb._setCalls.length).toBe(0);
    expect(mockDb._updateCalls.length).toBe(0);
  });

  it('조회 권한만 있는 사용자 POST 403 및 쓰기 0회', async () => {
    vi.mocked(verifyUser).mockResolvedValue({
      status: 200,
      uid: 'view_user',
      userData: { uid: 'view_user', company_code: cc, role: 'staff' },
    });
    vi.mocked(checkWritePermission).mockResolvedValue(false);

    const req = new NextRequest('http://localhost/api/finance/counterparties', {
      method: 'POST',
      body: JSON.stringify({ client_name: '새거래처' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mockDb._setCalls.length).toBe(0);
    expect(mockDb._updateCalls.length).toBe(0);
  });
});
