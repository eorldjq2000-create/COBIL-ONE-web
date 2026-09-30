import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';

describe('POST /api/system/dlq', () => {
  let batchSetMock: any;
  let batchCommitMock: any;
  let docMock: any;

  beforeEach(() => {
    vi.clearAllMocks();
    batchSetMock = vi.fn();
    batchCommitMock = vi.fn().mockResolvedValue(undefined);
    docMock = vi.fn((id?: string) => ({
      id: id || 'generated-id',
      collection: vi.fn(() => ({ doc: docMock })),
    }));
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({ doc: docMock })),
      batch: vi.fn(() => ({
        set: batchSetMock,
        commit: batchCommitMock,
      })),
    });
  });

  const createRequest = (body: unknown) =>
    new NextRequest('http://localhost:3000/api/system/dlq', {
      method: 'POST',
      body: JSON.stringify(body),
    });

  it('인증 없음 401 (쓰기 0회)', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await POST(
      createRequest({
        original_collection: 'Orders',
        payload_data: { test: 1 },
        error_message: 'network error',
      })
    );
    expect(res.status).toBe(401);
    expect(batchSetMock).not.toHaveBeenCalled();
    expect(batchCommitMock).not.toHaveBeenCalled();
  });

  it('payload 50KB 초과 400 (쓰기 0회)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP_1' },
    });

    // Create a payload larger than 50KB
    const largeString = 'x'.repeat(52 * 1024);
    const res = await POST(
      createRequest({
        original_collection: 'Orders',
        payload_data: { large: largeString },
        error_message: 'too big',
      })
    );
    expect(res.status).toBe(400);
    expect(batchSetMock).not.toHaveBeenCalled();
    expect(batchCommitMock).not.toHaveBeenCalled();
  });

  it('허용 밖 필드 400 (쓰기 0회)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP_1' },
    });

    const res = await POST(
      createRequest({
        original_collection: 'Orders',
        payload_data: { test: 1 },
        error_message: 'err',
        forbidden_field: 'malicious',
      })
    );
    expect(res.status).toBe(400);
    expect(batchSetMock).not.toHaveBeenCalled();
    expect(batchCommitMock).not.toHaveBeenCalled();
  });

  it('정상 → System_DLQ 1건 + 알림 1건(같은 배치), company_code는 토큰 값(본문 값 무시)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-123',
      userData: { company_code: 'TOKEN_COMPANY_CODE' },
    });

    const res = await POST(
      createRequest({
        original_collection: 'StockTransactions',
        payload_data: { item_id: 'ITEM_1', qty: 10 },
        error_message: 'Offline sync failed due to network',
        company_code: 'MALICIOUS_BODY_COMPANY', // 본문 값 무시되어야 함
      })
    );

    expect(res.status).toBe(200);
    expect(batchSetMock).toHaveBeenCalledTimes(2);
    expect(batchCommitMock).toHaveBeenCalledTimes(1);

    // 1st write: System_DLQ
    const dlqWriteData = batchSetMock.mock.calls[0][1];
    expect(dlqWriteData).toEqual({
      original_collection: 'StockTransactions',
      payload_data: { item_id: 'ITEM_1', qty: 10 },
      error_message: 'Offline sync failed due to network',
      user_uid: 'user-123',
      company_code: 'TOKEN_COMPANY_CODE', // verified from token!
      attempted_at: 'server-timestamp',
      created_at: 'server-timestamp',
      resolved: false,
      error_reason: 'Offline sync failed due to network',
    });

    // 2nd write: Notifications
    const notifWriteData = batchSetMock.mock.calls[1][1];
    expect(notifWriteData).toEqual({
      type: 'dlq_alert',
      title: '오프라인 전표 등록 실패',
      message: '권한 문제 또는 에러로 기안이 취소되었습니다. (Offline sync failed due to network)',
      payload_data: { item_id: 'ITEM_1', qty: 10 },
      collectionName: 'StockTransactions',
      status: 'unread',
      created_at: 'server-timestamp',
      auto_restore_available: true,
    });
  });
});
