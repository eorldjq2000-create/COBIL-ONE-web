import { beforeEach, describe, expect, it, vi } from 'vitest';
import crypto from 'crypto';
import { changePortalPassword } from './portalPasswordChange';
import { hashPortalPassword, StoredPortalCredential } from '@/lib/portal/password';
import { createStrictTx } from '@/lib/billing/testing/strictTx';

describe('portalPasswordChange service (P-4b2)', () => {
  const baseTime = 1_700_000_000_000;
  const oldPw = 'OldPassword123!';
  const newPw = 'NewSecurePassword456!';
  const email = 'user1@example.com';
  const cookieVal = 'device-cookie-val-123';
  const cookieHash = crypto.createHash('sha256').update(cookieVal).digest('hex');

  let store: Map<string, any>;
  let writes: Array<{ type: string; path: string; data?: any }>;
  let callOrder: string[];
  let mockDb: any;
  let mockAdminAuth: any;
  let user: any;
  let initialCred: StoredPortalCredential;

  beforeEach(async () => {
    vi.clearAllMocks();
    store = new Map();
    writes = [];
    callOrder = [];

    initialCred = await hashPortalPassword(oldPw);
    initialCred.cred_version = 1;
    user = { uid: 'u1', company_code: 'C1', client_id: 'CL1', session_version: 1 };

    store.set('PortalUsers/u1', { email, company_code: 'C1', client_id: 'CL1', session_version: 1, status: 'ACTIVE' });
    store.set('PortalUsers/u1/Private/credential', initialCred);
    store.set('PortalUsers/u1/Private/devices', {
      devices: [
        { h: cookieHash, created_at: baseTime, last_used_at: baseTime, expires_at: baseTime + 100000, fail_count: 0 },
        { h: 'other-h', created_at: baseTime, last_used_at: baseTime, expires_at: baseTime + 100000 },
      ],
    });

    const createDocMock = (fullPath: string) => ({
      id: fullPath.split('/').pop() || '',
      get: vi.fn(async () => {
        const data = store.get(fullPath);
        return { exists: data !== undefined, id: fullPath.split('/').pop() || '', data: () => data };
      }),
      collection: (subCol: string) => createColMock(`${fullPath}/${subCol}`),
    });

    const createColMock = (colPath: string): any => ({
      doc: (id: string) => createDocMock(`${colPath}/${id}`),
      add: vi.fn(async (data: any) => {
        writes.push({ type: 'add', path: colPath, data });
        return { id: 'log-id' };
      }),
    });

    mockDb = {
      collection: (col: string) => createColMock(col),
      runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => {
        callOrder.push('tx_start');
        const strictTx = createStrictTx({
          get: async (ref: any) => ref.get(),
          update: (ref: any, data: any) => {
            writes.push({ type: 'update', path: ref.id, data });
            store.set(`PortalUsers/u1`, { ...(store.get(`PortalUsers/u1`) || {}), ...data });
          },
          set: (ref: any, data: any) => {
            writes.push({ type: 'set', path: ref.id, data });
            if (ref.id === 'devices') store.set('PortalUsers/u1/Private/devices', data);
            else if (ref.id === 'credential') store.set('PortalUsers/u1/Private/credential', data);
          },
        });
        const res = await cb(strictTx);
        callOrder.push('tx_end');
        return res;
      }),
    };

    mockAdminAuth = {
      revokeRefreshTokens: vi.fn(async () => { callOrder.push('revokeRefreshTokens'); }),
      createCustomToken: vi.fn(async (uid: string, claims: any) => {
        callOrder.push('createCustomToken');
        return `mock-custom-token-for-${uid}-sv-${claims.sv}`;
      }),
    };
  });

  it('비밀번호 변경 성공: cred_version+1, session_version+1, 이 기기만 등록, revokeRefreshTokens 순서 검증', async () => {
    const res = await changePortalPassword(mockDb, mockAdminAuth, user, { current_password: oldPw, new_password: newPw }, cookieVal, undefined, baseTime);
    expect(res.ok).toBe(true);
    expect(res.status).toBe(200);

    expect(store.get('PortalUsers/u1').session_version).toBe(2);
    expect(store.get('PortalUsers/u1/Private/credential').cred_version).toBe(2);

    const devDoc = store.get('PortalUsers/u1/Private/devices');
    expect(devDoc.devices.length).toBe(1);
    expect(devDoc.devices[0].fail_count).toBe(0);

    expect(callOrder).toEqual(['tx_start', 'tx_end', 'revokeRefreshTokens', 'createCustomToken']);
    expect(mockAdminAuth.revokeRefreshTokens).toHaveBeenCalledWith('u1');
    expect(mockAdminAuth.createCustomToken).toHaveBeenCalledWith('u1', { portal: true, sv: 2 });
  });

  it('현재 틀림: 401, 그 기기 fail_count+1, session_version 그대로', async () => {
    const res = await changePortalPassword(mockDb, mockAdminAuth, user, { current_password: 'WrongPassword123!', new_password: newPw }, cookieVal, undefined, baseTime);
    expect(res.ok).toBe(false);
    expect(res.status).toBe(401);
    expect(store.get('PortalUsers/u1').session_version).toBe(1);

    const devDoc = store.get('PortalUsers/u1/Private/devices');
    const thisDev = devDoc.devices.find((d: any) => d.h === cookieHash);
    expect(thisDev.fail_count).toBe(1);
    expect(mockAdminAuth.revokeRefreshTokens).not.toHaveBeenCalled();
  });

  it('현재 5번째 틀림: 신뢰 해제 (devices 목록에서 삭제)', async () => {
    store.get('PortalUsers/u1/Private/devices').devices.find((d: any) => d.h === cookieHash).fail_count = 4;
    const res = await changePortalPassword(mockDb, mockAdminAuth, user, { current_password: 'WrongPassword123!', new_password: newPw }, cookieVal, undefined, baseTime);
    expect(res.ok).toBe(false);
    expect(res.status).toBe(401);
    const updatedDevices = store.get('PortalUsers/u1/Private/devices').devices;
    expect(updatedDevices.some((d: any) => d.h === cookieHash)).toBe(false);
  });

  it('새 비밀번호 규칙 위반 (9자, 이메일 일치, 반복 문자): 400 및 쓰기 0', async () => {
    let res = await changePortalPassword(mockDb, mockAdminAuth, user, { current_password: oldPw, new_password: 'Short1!' }, cookieVal, undefined, baseTime);
    expect(res.status).toBe(400);

    res = await changePortalPassword(mockDb, mockAdminAuth, user, { current_password: oldPw, new_password: email }, cookieVal, undefined, baseTime);
    expect(res.status).toBe(400);

    res = await changePortalPassword(mockDb, mockAdminAuth, user, { current_password: oldPw, new_password: 'aaaaaaaaaaaa' }, cookieVal, undefined, baseTime);
    expect(res.status).toBe(400);
    expect(writes.length).toBe(0);
  });

  it('현재와 같은 비밀번호: 400', async () => {
    const res = await changePortalPassword(mockDb, mockAdminAuth, user, { current_password: oldPw, new_password: oldPw }, cookieVal, undefined, baseTime);
    expect(res.status).toBe(400);
    expect(res.code).toBe('SAME_PASSWORD');
    expect(writes.length).toBe(0);
  });

  it('cred_version 바뀜: 401', async () => {
    const origRunTx = mockDb.runTransaction;
    mockDb.runTransaction = vi.fn(async (cb: any) => {
      const cred = store.get('PortalUsers/u1/Private/credential');
      cred.cred_version = 99;
      return origRunTx(cb);
    });
    const res = await changePortalPassword(mockDb, mockAdminAuth, user, { current_password: oldPw, new_password: newPw }, cookieVal, undefined, baseTime);
    expect(res.status).toBe(401);
    expect(res.code).toBe('CREDENTIAL_CHANGED');
  });
});
