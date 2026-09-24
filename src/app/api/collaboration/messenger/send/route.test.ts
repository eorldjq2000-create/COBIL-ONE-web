import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  mockDocGet: vi.fn(),
  mockMessengerAdd: vi.fn(),
  adminDb: {
    collection: vi.fn(),
  },
}));

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mocks.adminDb }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';

describe('POST /api/collaboration/messenger/send (Tenant Isolation & BOLA Defense)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.FIREBASE_PROJECT_ID = 'test-project';

    mocks.adminDb.collection.mockImplementation((collName: string) => {
      if (collName === 'Users') {
        return {
          doc: vi.fn(() => ({
            get: mocks.mockDocGet,
          })),
        };
      }
      if (collName === 'Companies') {
        return {
          doc: vi.fn((target_company_code: string) => ({
            collection: vi.fn((subColl: string) => ({
              add: (payload: any) => mocks.mockMessengerAdd(target_company_code, subColl, payload),
            })),
          })),
        };
      }
      return {};
    });
  });

  it('rejects unauthenticated request when Authorization header is missing', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized: 유효한 인증 정보가 없습니다', status: 401 });

    const req = new NextRequest('http://localhost:3000/api/collaboration/messenger/send', {
      method: 'POST',
      body: JSON.stringify({ content: '안녕하세요' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('ignores body companyCode and forces authenticated user company_code for messenger document path', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user_123',
      userData: { company_code: 'AUTHENTICATED_COMPANY', user_name: '테스트사용자' },
      status: 200,
    });
    mocks.mockMessengerAdd.mockResolvedValue({ id: 'msg_1' });

    const req = new NextRequest('http://localhost:3000/api/collaboration/messenger/send', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token' },
      body: JSON.stringify({
        content: 'BOLA 테스트 메시지',
        // eslint-disable-next-line no-restricted-syntax -- intentionally testing that legacy companyCode parameter is ignored
        companyCode: 'ATTACKER_COMPANY_TARGET',
        docData: { company_code: 'ATTACKER_COMPANY_TARGET' },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.mockMessengerAdd).toHaveBeenCalledWith(
      'AUTHENTICATED_COMPANY',
      'Messenger',
      expect.objectContaining({
        sender_uid: 'user_123',
        sender_name: '테스트사용자',
        content: 'BOLA 테스트 메시지',
      })
    );
  });

  it('rejects message to others chat room with 403 and 0 writes', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user_123',
      userData: { company_code: 'COMP_A', user_name: '사용자1' },
      status: 200,
    });

    // Request with chatId not including user_123
    const req = new NextRequest('http://localhost:3000/api/collaboration/messenger/send', {
      method: 'POST',
      body: JSON.stringify({
        content: '남의 대화방 침입 시도',
        chatId: 'user_456_user_789',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mocks.mockMessengerAdd).toHaveBeenCalledTimes(0);
  });

  it('rejects message when target user belongs to different company with 403', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user_123',
      userData: { company_code: 'COMP_A', user_name: '사용자1' },
      status: 200,
    });

    // Target user in different company
    mocks.mockDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ company_code: 'COMP_B' }),
    });

    const req = new NextRequest('http://localhost:3000/api/collaboration/messenger/send', {
      method: 'POST',
      body: JSON.stringify({
        content: '타사 직원과의 대화 시도',
        chatId: 'user_123_user_target',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mocks.mockMessengerAdd).toHaveBeenCalledTimes(0);
  });

  it('allows message for valid 1:1 chat with same company user with 200', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user_123',
      userData: { company_code: 'COMP_A', user_name: '사용자1' },
      status: 200,
    });

    // Target user in same company
    mocks.mockDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ company_code: 'COMP_A' }),
    });
    mocks.mockMessengerAdd.mockResolvedValue({ id: 'msg_new' });

    const req = new NextRequest('http://localhost:3000/api/collaboration/messenger/send', {
      method: 'POST',
      body: JSON.stringify({
        content: '정상 1:1 메시지',
        chatId: 'user_123_user_target',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.mockMessengerAdd).toHaveBeenCalledTimes(1);
    expect(mocks.mockMessengerAdd).toHaveBeenCalledWith(
      'COMP_A',
      'Messenger',
      expect.objectContaining({
        sender_uid: 'user_123',
        chatId: 'user_123_user_target',
        content: '정상 1:1 메시지',
        participants: ['user_123', 'user_target'],
      })
    );
  });
});
