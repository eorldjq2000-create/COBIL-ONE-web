import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const sendEachForMulticast = vi.fn();
  const fcmTokensGet = vi.fn();
  const fcmTokensDocDelete = vi.fn().mockResolvedValue({});
  const fcmTokensDoc = vi.fn(() => ({ delete: fcmTokensDocDelete }));
  const fcmTokensCollection = vi.fn(() => ({ get: fcmTokensGet, doc: fcmTokensDoc }));
  const userDocGet = vi.fn();
  const userDoc = vi.fn(() => ({ get: userDocGet, collection: fcmTokensCollection }));
  const adminDb = { collection: vi.fn(() => ({ doc: userDoc })) };
  const adminMessaging = { sendEachForMulticast };
  const verifyUser = vi.fn();

  return { sendEachForMulticast, fcmTokensGet, fcmTokensDocDelete, userDocGet, adminDb, adminMessaging, verifyUser };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebaseAdmin', () => ({ adminDb: mocks.adminDb, adminMessaging: mocks.adminMessaging }));

import { POST } from './route';

const makeReq = (body: any) =>
  new NextRequest('http://localhost/api/notifications/send', { method: 'POST', body: JSON.stringify(body) });

describe('/api/notifications/send', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'caller-1',
      userData: { uid: 'caller-1', company_code: 'COMP_A', role: 'admin' },
    });
    mocks.userDocGet.mockResolvedValue({ exists: true, data: () => ({ company_code: 'COMP_A' }) });
    mocks.fcmTokensGet.mockResolvedValue({
      empty: false,
      forEach: (cb: any) => cb({ data: () => ({ token: 'fcm-token-1' }) }),
    });
    mocks.sendEachForMulticast.mockResolvedValue({ successCount: 1, failureCount: 0, responses: [{ success: true }] });
  });

  it('1. 인증 실패 시 401을 반환하고 FCM 발송 0회', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await POST(makeReq({ targetUid: 'target-1', title: '알림', body: '내용' }));
    expect(res.status).toBe(401);
    expect(mocks.sendEachForMulticast).toHaveBeenCalledTimes(0);
  });

  it('2. 일반 직원(role: staff)이 호출 시 403 FORBIDDEN 반환 및 FCM 발송 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'caller-staff',
      userData: { uid: 'caller-staff', company_code: 'COMP_A', role: 'staff' },
    });
    const res = await POST(makeReq({ targetUid: 'target-1', title: '알림', body: '내용' }));
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.code).toBe('FORBIDDEN');
    expect(mocks.sendEachForMulticast).toHaveBeenCalledTimes(0);
  });

  it('3. 다른 회사 사용자에게 발송 시도 시 403을 반환하고 FCM 발송 0회', async () => {
    mocks.userDocGet.mockResolvedValue({ exists: true, data: () => ({ company_code: 'COMP_B' }) });
    const res = await POST(makeReq({ targetUid: 'target-1', title: '알림', body: '내용' }));
    expect(res.status).toBe(403);
    expect(mocks.sendEachForMulticast).toHaveBeenCalledTimes(0);
  });

  it('4. 대상 사용자 문서 없음 시 404를 반환하고 FCM 발송 0회', async () => {
    mocks.userDocGet.mockResolvedValue({ exists: false, data: () => null });
    const res = await POST(makeReq({ targetUid: 'nonexistent-user', title: '알림', body: '내용' }));
    expect(res.status).toBe(404);
    expect(mocks.sendEachForMulticast).toHaveBeenCalledTimes(0);
  });

  it('5. 호출자에게 company_code 가 없을 경우 403 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'caller-1', userData: { uid: 'caller-1', company_code: '', role: 'admin' } });
    const res = await POST(makeReq({ targetUid: 'target-1', title: '알림', body: '내용' }));
    expect(res.status).toBe(403);
    expect(mocks.sendEachForMulticast).toHaveBeenCalledTimes(0);
  });

  it('6. 같은 회사 사용자에게 발송 시 정상 발송 (200 OK) - admin/master', async () => {
    const res = await POST(makeReq({ targetUid: 'target-1', title: '알림', body: '내용' }));
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(mocks.sendEachForMulticast).toHaveBeenCalledTimes(1);

    // master 권한 사용자도 정상 발송
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'caller-master',
      userData: { uid: 'caller-master', company_code: 'COMP_A', role: 'master' },
    });
    const resMaster = await POST(makeReq({ targetUid: 'target-1', title: '마스터 알림', body: '내용' }));
    expect(resMaster.status).toBe(200);
  });

  it('7. 필수 파라미터 누락 시 400 반환', async () => {
    const res = await POST(makeReq({ targetUid: 'target-1' }));
    expect(res.status).toBe(400);
    expect(mocks.sendEachForMulticast).toHaveBeenCalledTimes(0);
  });

  it('8. 전송 실패 시에도 응답 본문에 failedTokens 원문이 노출되지 않음', async () => {
    mocks.sendEachForMulticast.mockResolvedValue({
      successCount: 0,
      failureCount: 1,
      responses: [{ success: false, error: { code: 'messaging/invalid-registration-token' } }],
    });
    const res = await POST(makeReq({ targetUid: 'target-1', title: '실패 알림', body: '내용' }));
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.failedTokens).toBeUndefined();
    expect(json.failureCount).toBe(1);
  });

  it('9. 요청자별 31번째 요청 시 429 Too Many Requests 반환 및 발송 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'caller-ratelimit-test',
      userData: { uid: 'caller-ratelimit-test', company_code: 'COMP_A', role: 'admin' },
    });

    for (let i = 0; i < 30; i++) {
      const res = await POST(makeReq({ targetUid: 'target-1', title: `알림 ${i}`, body: '내용' }));
      expect(res.status).toBe(200);
    }

    const multicastCallsAfter30 = mocks.sendEachForMulticast.mock.calls.length;
    const res31 = await POST(makeReq({ targetUid: 'target-1', title: '31번째 알림', body: '내용' }));
    expect(res31.status).toBe(429);
    expect(mocks.sendEachForMulticast.mock.calls.length).toBe(multicastCallsAfter30);
  });
});
