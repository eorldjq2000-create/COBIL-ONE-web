import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
  set: vi.fn(),
  doc: vi.fn(),
  collection: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));

import {
  recordApiAccess,
  recordClientEvent,
  recordLoginIfFresh,
  writeEvent,
} from './accessLog';

describe('accessLog core', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.set.mockResolvedValue({});

    const createDocMock = () => {
      const d: any = {
        set: mocks.set,
        get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ uid: 'u1', company_code: 'COMP_1' }) }),
      };
      d.collection = mocks.collection;
      return d;
    };

    mocks.doc.mockImplementation(() => createDocMock());
    mocks.collection.mockImplementation(() => ({
      doc: mocks.doc,
      collection: mocks.collection,
    }));
    mocks.getAdminDb.mockReturnValue({
      collection: mocks.collection,
    });
  });

  it('recordApiAccess: 범위 밖, company_code 없음, uid 없음 시 쓰기 0', async () => {
    const req = new NextRequest('http://localhost/api/inventory/items');
    await recordApiAccess(req, '/api/inventory/items', 'u1', { uid: 'u1', company_code: 'COMP_1' });
    expect(mocks.set).not.toHaveBeenCalled();

    const hrReq = new NextRequest('http://localhost/api/hr/staff');
    await recordApiAccess(hrReq, '/api/hr/staff', 'u1', { uid: 'u1', company_code: '' });
    expect(mocks.set).not.toHaveBeenCalled();

    await recordApiAccess(hrReq, '/api/hr/staff', '', { uid: 'u1', company_code: 'COMP_1' });
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it('recordApiAccess: 정상 시 1회 쓰기 (merge: true, Companies/{cc}/AccessLogs/{day}_{uid})', async () => {
    const req = new NextRequest('http://localhost/api/hr/staff?targetUid=u2', {
      headers: { 'x-forwarded-for': '203.0.113.195' },
    });
    await recordApiAccess(req, '/api/hr/staff', 'u1', { uid: 'u1', company_code: 'COMP_1', role: 'admin' });

    expect(mocks.collection).toHaveBeenCalledWith('Companies');
    expect(mocks.doc).toHaveBeenCalledWith('COMP_1');
    expect(mocks.collection).toHaveBeenCalledWith('AccessLogs');
    expect(mocks.set).toHaveBeenCalledTimes(1);
    expect(mocks.set).toHaveBeenCalledWith(
      expect.objectContaining({
        uid: 'u1',
        role: 'admin',
        events: expect.anything(),
      }),
      { merge: true }
    );
  });

  it('recordApiAccess: bodyUsed, multipart, 64KB 초과 시 본문 없이 기록', async () => {
    const reqUsed = new NextRequest('http://localhost/api/hr/staff', { method: 'POST', body: JSON.stringify({ targetUid: 'u9' }) });
    await reqUsed.json(); // bodyUsed = true
    await recordApiAccess(reqUsed, '/api/hr/staff', 'u1', { uid: 'u1', company_code: 'COMP_1' });
    expect(mocks.set).toHaveBeenCalledTimes(1);

    mocks.set.mockClear();
    const reqMulti = new NextRequest('http://localhost/api/hr/staff', {
      method: 'POST',
      headers: { 'content-type': 'multipart/form-data; boundary=xyz' },
    });
    await recordApiAccess(reqMulti, '/api/hr/staff', 'u1', { uid: 'u1', company_code: 'COMP_1' });
    expect(mocks.set).toHaveBeenCalledTimes(1);

    mocks.set.mockClear();
    const reqLarge = new NextRequest('http://localhost/api/hr/staff', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': '70000' },
    });
    await recordApiAccess(reqLarge, '/api/hr/staff', 'u1', { uid: 'u1', company_code: 'COMP_1' });
    expect(mocks.set).toHaveBeenCalledTimes(1);
  });

  it('recordApiAccess: Firestore 오류 발생 시 throw 없음 (fail-open)', async () => {
    mocks.set.mockRejectedValue(new Error('Firestore connection reset'));
    const req = new NextRequest('http://localhost/api/hr/staff');
    await expect(recordApiAccess(req, '/api/hr/staff', 'u1', { uid: 'u1', company_code: 'COMP_1' })).resolves.not.toThrow();
  });

  it('writeEvent: 크기 초과 오류 시 _h{HH} 문서에 overflow 기록', async () => {
    const sizeErr = new Error('Document exceeds the maximum allowed size of 1048576 bytes');
    mocks.set.mockRejectedValueOnce(sizeErr).mockResolvedValueOnce({});

    await writeEvent(
      'COMP_1',
      'u1',
      { uid: 'u1', company_code: 'COMP_1' },
      { t: Date.now(), k: 'API', p: '/api/hr/staff', ip: '127.0.0.1', r: 'OK', i: '12345678' }
    );

    expect(mocks.set).toHaveBeenCalledTimes(2);
    expect(mocks.set).toHaveBeenLastCalledWith(
      expect.objectContaining({ overflow: true }),
      { merge: true }
    );
  });

  it('recordClientEvent: 정상 시 쓰기 1, Firestore 오류 시 rethrow', async () => {
    await recordClientEvent({
      company_code: 'COMP_1',
      uid: 'u1',
      userData: { uid: 'u1', company_code: 'COMP_1' },
      kind: 'VIEW',
      screen: 'hr.staff',
      ip: '127.0.0.1',
    });
    expect(mocks.set).toHaveBeenCalledTimes(1);

    mocks.set.mockRejectedValue(new Error('DB Down'));
    await expect(
      recordClientEvent({
        company_code: 'COMP_1',
        uid: 'u1',
        userData: { uid: 'u1', company_code: 'COMP_1' },
        kind: 'VIEW',
        screen: 'hr.staff',
        ip: '127.0.0.1',
      })
    ).rejects.toThrow('DB Down');
  });

  it('recordLoginIfFresh: 30초 전 LOGIN 1건, 10분 전 0건, 깨진 토큰/회사 없음 0건 (throw 없음)', async () => {
    const freshPayload = { auth_time: Math.floor(Date.now() / 1000) - 30, user_id: 'u_login' };
    const freshToken = `header.${Buffer.from(JSON.stringify(freshPayload)).toString('base64url')}.sig`;

    const userDocMock: any = {
      get: vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({ uid: 'u_login', company_code: 'COMP_LOGIN' }),
      }),
      collection: mocks.collection,
      set: mocks.set,
    };

    mocks.collection.mockImplementation((name: string) => {
      if (name === 'Users') {
        return { doc: () => userDocMock };
      }
      return { doc: mocks.doc, collection: mocks.collection };
    });

    const req = new NextRequest('http://localhost/api/auth/session');
    await recordLoginIfFresh(freshToken, req);
    expect(mocks.set).toHaveBeenCalledTimes(1);

    mocks.set.mockClear();
    const oldPayload = { auth_time: Math.floor(Date.now() / 1000) - 600, user_id: 'u_login' };
    const oldToken = `header.${Buffer.from(JSON.stringify(oldPayload)).toString('base64url')}.sig`;
    await recordLoginIfFresh(oldToken, req);
    expect(mocks.set).not.toHaveBeenCalled();

    mocks.set.mockClear();
    await expect(recordLoginIfFresh('invalid-token', req)).resolves.not.toThrow();
    expect(mocks.set).not.toHaveBeenCalled();

    userDocMock.get.mockResolvedValueOnce({ exists: true, data: () => ({ uid: 'u_login' }) }); // no company_code
    await recordLoginIfFresh(freshToken, req);
    expect(mocks.set).not.toHaveBeenCalled();
  });
});
