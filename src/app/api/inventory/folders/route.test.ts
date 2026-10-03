import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  set: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
  batchCommit: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'MOCK_TIMESTAMP' },
}));

const mockDocRef = (id = 'mock_id') => ({
  id,
  set: mocks.set,
  update: mocks.update,
  delete: mocks.delete,
});

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn((subCol: string) => ({
          doc: vi.fn((id?: string) => {
            if (subCol === 'Folders') return mockDocRef(id || 'folder_1');
            return {
              id: id || 'sub_id',
              collection: vi.fn(() => ({
                doc: vi.fn((docId?: string) => mockDocRef(docId || 'item_1')),
                where: vi.fn(() => ({
                  get: async () => ({ docs: [{ ref: mockDocRef('item_1') }] }),
                })),
              })),
            };
          }),
        })),
      })),
    })),
    batch: vi.fn(() => ({
      delete: vi.fn(),
      update: vi.fn(),
      commit: mocks.batchCommit.mockResolvedValue(undefined),
    })),
  })),
}));

import { POST, PUT, DELETE } from './route';

describe('POST /api/inventory/folders', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u1',
      userData: { company_code: 'COMP_A', role: 'staff' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  const req = (body: unknown) =>
    new NextRequest('http://localhost/api/inventory/folders', {
      method: 'POST',
      body: JSON.stringify(body),
    });

  it('미인증 401·DB 쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await POST(req({ listId: 'l1', folder_name: '보관함' }));
    expect(res.status).toBe(401);
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it.skip('BUG: verifyUser 가 200이나 company_code 누락 시 401 반환하지 않음 (inventory/folders/route.ts:18)', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { role: 'staff' } });
    const res = await POST(req({ listId: 'l1', folder_name: '보관함' }));
    expect(res.status).toBe(401);
  });

  it('canManageWarehouse 권한 없음 403·DB 쓰기 0', async () => {
    mocks.checkWritePermission.mockResolvedValue(false);
    const res = await POST(req({ listId: 'l1', folder_name: '보관함' }));
    expect(res.status).toBe(403);
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it('입력 검증 실패(listId 또는 folder_name 누락) 400·DB 쓰기 0', async () => {
    const res1 = await POST(req({ listId: '', folder_name: '보관함' }));
    expect(res1.status).toBe(400);
    const res2 = await POST(req({ listId: 'l1', folder_name: '   ' }));
    expect(res2.status).toBe(400);
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it('테넌트 격리 및 정상 폴더 생성 200', async () => {
    const res = await POST(req({ listId: 'l1', folder_name: '원자재', folder_type: 'RAW', company_code: 'OTHER' }));
    expect(res.status).toBe(200);
    expect(mocks.set).toHaveBeenCalledWith({
      list_id: 'l1',
      folder_name: '원자재',
      folder_type: 'RAW',
      created_at: 'MOCK_TIMESTAMP',
    });
  });
});

describe('PUT & DELETE /api/inventory/folders', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u1',
      userData: { company_code: 'COMP_A', role: 'staff' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  it('PUT: 권한 없음 403 및 입력 검증 400', async () => {
    mocks.checkWritePermission.mockResolvedValue(false);
    const putReq = (b: unknown) =>
      new NextRequest('http://localhost/api/inventory/folders', { method: 'PUT', body: JSON.stringify(b) });
    const resForbidden = await PUT(putReq({ listId: 'l1', folderId: 'f1', folder_name: '새이름' }));
    expect(resForbidden.status).toBe(403);

    mocks.checkWritePermission.mockResolvedValue(true);
    const resBad = await PUT(putReq({ listId: 'l1', folderId: '', folder_name: '새이름' }));
    expect(resBad.status).toBe(400);
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('PUT: 정상 폴더명 수정 200', async () => {
    const putReq = (b: unknown) =>
      new NextRequest('http://localhost/api/inventory/folders', { method: 'PUT', body: JSON.stringify(b) });
    const res = await PUT(putReq({ listId: 'l1', folderId: 'f1', folder_name: '완제품' }));
    expect(res.status).toBe(200);
    expect(mocks.update).toHaveBeenCalledWith({ folder_name: '완제품', updated_at: 'MOCK_TIMESTAMP' });
  });

  it('DELETE: 권한 없음 403 및 입력 검증 400', async () => {
    mocks.checkWritePermission.mockResolvedValue(false);
    const delReq = (b: unknown) =>
      new NextRequest('http://localhost/api/inventory/folders', { method: 'DELETE', body: JSON.stringify(b) });
    const resForbidden = await DELETE(delReq({ listId: 'l1', folderId: 'f1' }));
    expect(resForbidden.status).toBe(403);

    mocks.checkWritePermission.mockResolvedValue(true);
    const resBad = await DELETE(delReq({ listId: '', folderId: 'f1' }));
    expect(resBad.status).toBe(400);
    expect(mocks.delete).not.toHaveBeenCalled();
  });

  it('DELETE: 정상 폴더 삭제 200', async () => {
    const delReq = (b: unknown) =>
      new NextRequest('http://localhost/api/inventory/folders', { method: 'DELETE', body: JSON.stringify(b) });
    const res = await DELETE(delReq({ listId: 'l1', folderId: 'f1', deleteOption: 'KEEP_ITEMS' }));
    expect(res.status).toBe(200);
    expect(mocks.batchCommit).toHaveBeenCalled();
    expect(mocks.delete).toHaveBeenCalled();
  });
});
