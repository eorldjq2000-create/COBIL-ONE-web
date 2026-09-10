import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const sendEachForMulticast = vi.fn();
  const fcmTokensGet = vi.fn();
  const fcmTokensDocDelete = vi.fn().mockResolvedValue({});
  const fcmTokensDoc = vi.fn(() => ({ delete: fcmTokensDocDelete }));
  const fcmTokensCollection = vi.fn(() => ({
    get: fcmTokensGet,
    doc: fcmTokensDoc,
  }));
  const userDocGet = vi.fn();
  const userDoc = vi.fn(() => ({
    get: userDocGet,
    collection: fcmTokensCollection,
  }));
  const usersCollection = vi.fn(() => ({ doc: userDoc }));
  const adminDb = {
    collection: vi.fn((name: string) => {
      if (name === 'Users') return { doc: userDoc };
      return { doc: userDoc };
    }),
  };
  const adminMessaging = {
    sendEachForMulticast,
  };
  const verifyUser = vi.fn();

  return {
    sendEachForMulticast,
    fcmTokensGet,
    fcmTokensDocDelete,
    userDocGet,
    adminDb,
    adminMessaging,
    verifyUser,
  };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: mocks.adminDb,
  adminMessaging: mocks.adminMessaging,
}));

import { POST } from './route';

describe('/api/notifications/send', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { uid: 'caller-1', company_code: 'COMP_A' },
    });
    mocks.userDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ company_code: 'COMP_A' }),
    });
    mocks.fcmTokensGet.mockResolvedValue({
      empty: false,
      forEach: (cb: any) => cb({ data: () => ({ token: 'fcm-token-1' }) }),
    });
    mocks.sendEachForMulticast.mockResolvedValue({
      successCount: 1,
      failureCount: 0,
      responses: [{ success: true }],
    });
  });

  it('1. 인증 실패 시 401을 반환하고 FCM 발송 0회', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

    const req = new NextRequest('http://localhost/api/notifications/send', {
      method: 'POST',
      body: JSON.stringify({ targetUid: 'target-1', title: '알림', body: '내용' }),
    });
    const res = await POST(req);

    expect(res.status).toBe(401);
    expect(mocks.sendEachForMulticast).toHaveBeenCalledTimes(0);
  });

  it('2. 🔴 다른 회사 사용자에게 발송 시도 시 403을 반환하고 FCM 발송 0회', async () => {
    mocks.userDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ company_code: 'COMP_B' }),
    });

    const req = new NextRequest('http://localhost/api/notifications/send', {
      method: 'POST',
      body: JSON.stringify({ targetUid: 'target-1', title: '알림', body: '내용' }),
    });
    const res = await POST(req);

    expect(res.status).toBe(403);
    expect(mocks.sendEachForMulticast).toHaveBeenCalledTimes(0);
  });

  it('3. 대상 사용자 문서 없음 시 404를 반환하고 FCM 발송 0회', async () => {
    mocks.userDocGet.mockResolvedValue({
      exists: false,
      data: () => null,
    });

    const req = new NextRequest('http://localhost/api/notifications/send', {
      method: 'POST',
      body: JSON.stringify({ targetUid: 'nonexistent-user', title: '알림', body: '내용' }),
    });
    const res = await POST(req);

    expect(res.status).toBe(404);
    expect(mocks.sendEachForMulticast).toHaveBeenCalledTimes(0);
  });

  it('4. 🔴 호출자에게 company_code 가 없을 경우 403 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { uid: 'caller-1', company_code: '' },
    });

    const req = new NextRequest('http://localhost/api/notifications/send', {
      method: 'POST',
      body: JSON.stringify({ targetUid: 'target-1', title: '알림', body: '내용' }),
    });
    const res = await POST(req);

    expect(res.status).toBe(403);
    expect(mocks.sendEachForMulticast).toHaveBeenCalledTimes(0);
  });

  it('5. 같은 회사 사용자에게 발송 시 정상 발송 (200 OK)', async () => {
    const req = new NextRequest('http://localhost/api/notifications/send', {
      method: 'POST',
      body: JSON.stringify({ targetUid: 'target-1', title: '알림', body: '내용' }),
    });
    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(mocks.sendEachForMulticast).toHaveBeenCalledTimes(1);
  });

  it('6. 필수 파라미터 누락 시 400 반환', async () => {
    const req = new NextRequest('http://localhost/api/notifications/send', {
      method: 'POST',
      body: JSON.stringify({ targetUid: 'target-1' }),
    });
    const res = await POST(req);

    expect(res.status).toBe(400);
    expect(mocks.sendEachForMulticast).toHaveBeenCalledTimes(0);
  });
});
