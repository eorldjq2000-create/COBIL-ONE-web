import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  mockBatchSet: vi.fn(),
  mockBatchCommit: vi.fn(),
  mockLocationGet: vi.fn(),
  mockCompanyGet: vi.fn(),
  adminDb: {
    collection: vi.fn(),
    batch: vi.fn(),
  },
}));

vi.mock('@/lib/firebaseAdmin', () => ({ adminDb: mocks.adminDb }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';

describe('POST /api/inventory/items (Location master integration)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.FIREBASE_PROJECT_ID = 'test-project';

    mocks.mockCompanyGet.mockResolvedValue({ exists: true, data: () => ({ branch_isolation: false }) });

    mocks.adminDb.collection.mockImplementation((col: string) => ({
      doc: vi.fn(() => ({
        get: mocks.mockCompanyGet,
        collection: vi.fn((sub: string) => {
          if (sub === 'Locations') {
            return {
              doc: vi.fn(() => ({
                get: mocks.mockLocationGet,
              })),
            };
          }
          return {
            doc: vi.fn(() => ({
              collection: vi.fn(() => ({
                doc: vi.fn(() => ({ id: 'new-item-id' })),
              })),
            })),
          };
        }),
      })),
    }));

    mocks.adminDb.batch.mockReturnValue({
      set: mocks.mockBatchSet,
      commit: mocks.mockBatchCommit,
    });

    mocks.verifyUser.mockResolvedValue({
      uid: 'user_123',
      userData: { company_code: 'COMP_A', user_name: '관리자', branch: 'HQ' },
      status: 200,
    });
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  const makeReq = (body: Record<string, unknown>) =>
    new NextRequest('http://localhost:3000/api/inventory/items', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  const baseBody = {
    company_code: 'COMP_A',
    listId: 'LIST_1',
    folderId: 'FOLDER_1',
    item_name: '신규 부품',
  };

  it('유효한 location_id 가 주어지면 location_id 와 위치 코드가 함께 저장된다', async () => {
    mocks.mockLocationGet.mockResolvedValue({
      exists: true,
      id: 'loc-1',
      data: () => ({ warehouse_id: 'LIST_1', is_active: true, code: 'LOC-A01' }),
    });

    const res = await POST(makeReq({ ...baseBody, location_id: 'loc-1' }));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(mocks.mockBatchCommit).toHaveBeenCalledTimes(1);

    const firstSetCall = mocks.mockBatchSet.mock.calls[0];
    expect(firstSetCall[1]).toMatchObject({
      location_id: 'loc-1',
      location: 'LOC-A01',
    });
  });

  it('비활성화된 위치를 지정하면 400 에러를 반환하고 생성되지 않는다 (생성 0회)', async () => {
    mocks.mockLocationGet.mockResolvedValue({
      exists: true,
      id: 'loc-inactive',
      data: () => ({ warehouse_id: 'LIST_1', is_active: false, code: 'LOC-INACTIVE' }),
    });

    const res = await POST(makeReq({ ...baseBody, location_id: 'loc-inactive' }));
    const json = await res.json();

    expect(res.status).toBe(400);
    expect(json.success).toBe(false);
    expect(json.code).toBe('LOCATION_INACTIVE');
    expect(mocks.mockBatchCommit).not.toHaveBeenCalled();
    expect(mocks.mockBatchSet).not.toHaveBeenCalled();
  });

  it('location_id 가 없으면 기존과 동일하게 location_id 없이 저장된다', async () => {
    const res = await POST(makeReq({ ...baseBody, location: '직접텍스트' }));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(mocks.mockBatchCommit).toHaveBeenCalledTimes(1);

    const firstSetCall = mocks.mockBatchSet.mock.calls[0];
    expect(firstSetCall[1].location).toBe('직접텍스트');
    expect('location_id' in firstSetCall[1]).toBe(false);
  });
});
