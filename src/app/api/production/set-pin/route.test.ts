import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { hashPin, resolveAndVerifyPin } from '@/lib/production/pinVerification';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { POST } from './route';

describe('POST /api/production/set-pin', () => {
  let mockUserDoc: any;
  let mockSecDoc: any;
  let secSetMock: any;

  const postPin = (body: any) =>
    POST(new NextRequest('http://localhost:3000/api/production/set-pin', {
      method: 'POST',
      body: JSON.stringify(body),
    }));

  beforeEach(() => {
    vi.clearAllMocks();
    mockUserDoc = { exists: true, data: () => ({ is_approved: true, company_code: 'COMP_A', employee_id: 'EMP001' }) };
    mockSecDoc = { exists: false, data: () => ({}) };
    secSetMock = vi.fn().mockResolvedValue({ writeTime: new Date() });

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'uid-user-1',
      userData: { company_code: 'COMP_A', employee_id: 'EMP001' },
    });

    const userRef = {
      get: vi.fn(async () => mockUserDoc),
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({ get: vi.fn(async () => mockSecDoc), set: secSetMock })),
      })),
    };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((colName: string) => {
        if (colName === 'Users') {
          return {
            doc: vi.fn(() => userRef),
            where: vi.fn(() => ({
              where: vi.fn(() => ({
                limit: vi.fn(() => ({
                  get: vi.fn().mockResolvedValue({
                    empty: !mockUserDoc.exists,
                    docs: mockUserDoc.exists ? [{ id: 'uid-user-1', data: mockUserDoc.data }] : [],
                  }),
                })),
              })),
            })),
          };
        }
        return {};
      }),
    });
  });

  it('[시험 1] 새 PIN 설정: 저장 payload에 pin_salt가 존재함', async () => {
    const res = await postPin({ newPin: '1234' });
    expect(res.status).toBe(200);
    expect(secSetMock).toHaveBeenCalledTimes(1);
    const [payload, options] = secSetMock.mock.calls[0];
    expect(payload).toHaveProperty('pin_salt');
    expect(payload).toHaveProperty('pin_hash');
    expect(typeof payload.pin_salt).toBe('string');
    expect(payload.pin_salt.length).toBeGreaterThan(0);
    expect(options).toEqual({ merge: true });
  });

  it('[시험 2] 같은 PIN을 두 번 설정: 매번 새 salt가 생성되어 두 해시가 다름', async () => {
    const res1 = await postPin({ newPin: '1234' });
    expect(res1.status).toBe(200);
    const payload1 = secSetMock.mock.calls[0][0];

    const res2 = await postPin({ newPin: '1234' });
    expect(res2.status).toBe(200);
    const payload2 = secSetMock.mock.calls[1][0];

    expect(payload1.pin_salt).not.toBe(payload2.pin_salt);
    expect(payload1.pin_hash).not.toBe(payload2.pin_hash);
  });

  it('[시험 3] salt 저장 후 resolveAndVerifyPin: 설정↔검증 배선 정상 연결', async () => {
    const res = await postPin({ newPin: '1234' });
    expect(res.status).toBe(200);
    const payload = secSetMock.mock.calls[0][0];
    mockSecDoc = { exists: true, data: () => payload };

    const verifyRes = await resolveAndVerifyPin('COMP_A', 'EMP001', '1234', mocks.getAdminDb());
    expect(verifyRes).toEqual({ ok: true, uid: 'uid-user-1' });
  });

  it('[시험 4] 기존 사용자(pin_salt 없음)가 PIN 변경: 현재 PIN 통과 후 새 salt로 저장', async () => {
    const legacyHash = hashPin('1234');
    mockSecDoc = { exists: true, data: () => ({ pin_hash: legacyHash }) };

    const res = await postPin({ currentPin: '1234', newPin: '5678' });
    expect(res.status).toBe(200);
    expect(secSetMock).toHaveBeenCalledTimes(1);
    const [payload, options] = secSetMock.mock.calls[0];
    expect(payload.pin_salt).toBeDefined();
    expect(payload.pin_hash).toBe(hashPin('5678', payload.pin_salt));
    expect(options).toEqual({ merge: true });
  });

  it('[시험 5] pin_salt 없는 문서로 검증 시도: 기존대로 NO_PIN_SET', async () => {
    const legacyHash = hashPin('1234');
    mockSecDoc = { exists: true, data: () => ({ pin_hash: legacyHash }) };

    const verifyRes = await resolveAndVerifyPin('COMP_A', 'EMP001', '1234', mocks.getAdminDb());
    expect(verifyRes).toEqual({ ok: false, reason: 'NO_PIN_SET' });
  });

  it('[시험 6] 현재 PIN 불일치: 400 반환 및 Firestore 저장 0회', async () => {
    const salt = 'existing_salt';
    mockSecDoc = { exists: true, data: () => ({ pin_hash: hashPin('1234', salt), pin_salt: salt }) };

    const res = await postPin({ currentPin: '9999', newPin: '5678' });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('현재 PIN이 일치하지 않습니다');
    expect(secSetMock).toHaveBeenCalledTimes(0);
  });

  it('[시험 7] 본인이 아닌 사용자의 PIN 설정 시도: 403 반환 및 Firestore 저장 0회', async () => {
    const res = await postPin({ targetUid: 'other-user-999', newPin: '1234' });
    expect(res.status).toBe(403);
    expect((await res.json()).error).toContain('본인의 PIN만 설정할 수 있습니다');
    expect(secSetMock).toHaveBeenCalledTimes(0);
  });

  it('기타 검증: 인증 실패(401), 포맷 에러(400), currentPin 누락(400), 유저 미존재(404) 모두 저장 0회', async () => {
    mocks.verifyUser.mockResolvedValueOnce({ status: 401, error: 'Unauthorized' });
    expect((await postPin({ newPin: '1234' })).status).toBe(401);

    expect((await postPin({ newPin: 'abcd' })).status).toBe(400);

    mockSecDoc = { exists: true, data: () => ({ pin_hash: 'some-hash' }) };
    expect((await postPin({ newPin: '1234' })).status).toBe(400);

    mockUserDoc = { exists: false };
    expect((await postPin({ newPin: '1234' })).status).toBe(404);

    expect(secSetMock).toHaveBeenCalledTimes(0);
  });
});
