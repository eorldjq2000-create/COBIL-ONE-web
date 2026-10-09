import { describe, it, expect } from 'vitest';
import crypto from 'crypto';
import { decideLoginInTx } from './portalLoginTx';
import { createStrictTx } from '@/lib/billing/testing/strictTx';

function makeMockDb(initial: { user?: any; cred?: any; devices?: any }) {
  const store = {
    user: initial.user ? { ...initial.user } : null,
    cred: initial.cred ? { ...initial.cred } : null,
    devices: initial.devices ? { ...initial.devices } : { items: [] },
  };
  const getDoc = (t: string) => ({
    exists: !!(t === 'u' ? store.user : t === 'c' ? store.cred : store.devices),
    data: () => (t === 'u' ? store.user : t === 'c' ? store.cred : store.devices),
  });
  const db: any = {
    collection: () => ({
      doc: () => ({
        _t: 'u',
        collection: () => ({ doc: (_s: string) => ({ _t: _s === 'credential' ? 'c' : 'd' }) }),
      }),
    }),
  };
  const underlyingTx = {
    get: async (ref: any) => getDoc(ref._t),
    update: (ref: any, d: any) => { if (ref._t === 'u') store.user = { ...store.user, ...d }; },
    set: (ref: any, d: any) => {
      if (ref._t === 'c') store.cred = { ...d };
      else if (ref._t === 'd') store.devices = { ...d };
    },
  };
  return { db, store, createTx: () => createStrictTx(underlyingTx) };
}

describe('portalLoginTx - decideLoginInTx', () => {
  const baseUser = { status: 'ACTIVE', company_code: 'COMP1', client_id: 'CLI1', session_version: 1, lock: {} };
  const baseCred = { cred_version: 1, hash: 'h', salt: 's' };

  it('cred_version 바뀜 -> 401, 카운트 0', async () => {
    const { db, store, createTx } = makeMockDb({ user: baseUser, cred: { ...baseCred, cred_version: 2 } });
    const res = await decideLoginInTx(createTx(), db, 'u1', {
      credVersionSeen: 1, hashOk: true, sourceKeys: { ip: 'ip:1', net: 'net:1' }, nowMs: 1000,
    });
    expect(res.allowed).toBe(false);
    expect(res.status).toBe(401);
    expect(store.user.lock).toEqual({});
  });

  it('DISABLED 해시 맞음 -> 403, 카운트 그대로', async () => {
    const { db, store, createTx } = makeMockDb({ user: { ...baseUser, status: 'DISABLED' }, cred: baseCred });
    const res = await decideLoginInTx(createTx(), db, 'u1', {
      credVersionSeen: 1, hashOk: true, sourceKeys: { ip: 'ip:1', net: 'net:1' }, nowMs: 1000,
    });
    expect(res.allowed).toBe(false);
    expect(res.status).toBe(403);
    expect(store.user.lock).toEqual({});
  });

  it('PENDING_EMAIL -> 허용, 기기 등록 0', async () => {
    const { db, store, createTx } = makeMockDb({ user: { ...baseUser, status: 'PENDING_EMAIL' }, cred: baseCred });
    const res = await decideLoginInTx(createTx(), db, 'u1', {
      credVersionSeen: 1, hashOk: true, sourceKeys: { ip: 'ip:1', net: 'net:1' }, nowMs: 1000,
    });
    expect(res.allowed).toBe(true);
    expect(res.newDeviceCookie).toBeUndefined();
    expect(store.devices.items).toHaveLength(0);
  });

  it('IP 하나로 계정 잠금 불가 (15분 5회 넘어도 nd_fails 5 이하)', async () => {
    const { db, store, createTx } = makeMockDb({ user: baseUser, cred: baseCred });
    for (let i = 0; i < 7; i++) {
      await decideLoginInTx(createTx(), db, 'u1', {
        credVersionSeen: 1, hashOk: false, sourceKeys: { ip: 'ip:1', net: 'net:1' }, nowMs: 1000 + i * 10,
      });
    }
    expect(store.user.lock.nd_fails).toBeLessThanOrEqual(5);
    expect(store.user.lock.nd_locked_until).toBeUndefined();
  });

  it('대역 2곳 분산 20회 -> nd 잠금 1분, 두 번째 2분', async () => {
    const { db, store, createTx } = makeMockDb({ user: baseUser, cred: baseCred });
    let now = 1000;
    for (let i = 0; i < 20; i++) {
      const netIdx = Math.floor(i / 10);
      const ipIdx = Math.floor(i / 5);
      await decideLoginInTx(createTx(), db, 'u1', {
        credVersionSeen: 1, hashOk: false, sourceKeys: { ip: `ip:${ipIdx}`, net: `net:${netIdx}` }, nowMs: now += 10,
      });
    }
    expect(store.user.lock.nd_lock_count).toBe(1);
    expect(store.user.lock.nd_locked_until).toBe(now + 60_000);

    const lockedRes = await decideLoginInTx(createTx(), db, 'u1', {
      credVersionSeen: 1, hashOk: true, sourceKeys: { ip: 'ip:new', net: 'net:new' }, nowMs: now + 10,
    });
    expect(lockedRes.allowed).toBe(false);
    expect(lockedRes.status).toBe(423);

    // 2nd lock
    store.user.lock.nd_locked_until = now + 60_000;
    now += 60_001; // lock expired
    for (let i = 0; i < 20; i++) {
      const netIdx = 2 + Math.floor(i / 10);
      const ipIdx = 4 + Math.floor(i / 5);
      await decideLoginInTx(createTx(), db, 'u1', {
        credVersionSeen: 1, hashOk: false, sourceKeys: { ip: `ip:${ipIdx}`, net: `net:${netIdx}` }, nowMs: now += 10,
      });
    }
    expect(store.user.lock.nd_lock_count).toBe(2);
    expect(store.user.lock.nd_locked_until).toBe(now + 120_000);
  });

  it('아는 기기는 nd 잠금 무시 & 5회 실패 시 신뢰 해제', async () => {
    const rawCookie = 'my-trusted-cookie';
    const devHash = crypto.createHash('sha256').update(rawCookie).digest('hex');
    const device = { h: devHash, created_at: 1000, last_used_at: 1000, expires_at: 1000 + 100_000, fail_count: 0 };
    const { db, store, createTx } = makeMockDb({
      user: { ...baseUser, lock: { nd_locked_until: 50_000 } },
      cred: baseCred,
      devices: { items: [device] },
    });

    const okRes = await decideLoginInTx(createTx(), db, 'u1', {
      credVersionSeen: 1, hashOk: true, deviceHash: devHash, sourceKeys: { ip: 'ip:1', net: 'net:1' }, nowMs: 2000,
    });
    expect(okRes.allowed).toBe(true);

    for (let i = 0; i < 5; i++) {
      await decideLoginInTx(createTx(), db, 'u1', {
        credVersionSeen: 1, hashOk: false, deviceHash: devHash, sourceKeys: { ip: 'ip:1', net: 'net:1' }, nowMs: 3000 + i * 10,
      });
    }
    expect(store.devices.items.some((d: any) => d.h === devHash)).toBe(false);
  });

  it('성공 시 회전 (새 쿠키 값, expires_at 그대로)', async () => {
    const oldHash = crypto.createHash('sha256').update('old-c').digest('hex');
    const exp = 500_000;
    const { db, store, createTx } = makeMockDb({
      user: baseUser, cred: baseCred, devices: { items: [{ h: oldHash, created_at: 100, last_used_at: 100, expires_at: exp }] },
    });
    const res = await decideLoginInTx(createTx(), db, 'u1', {
      credVersionSeen: 1, hashOk: true, deviceHash: oldHash, sourceKeys: { ip: 'ip:1', net: 'net:1' }, nowMs: 2000,
    });
    expect(res.allowed).toBe(true);
    expect(res.newDeviceCookie).toBeDefined();
    const rotatedDev = store.devices.items[0];
    expect(rotatedDev.expires_at).toBe(exp);
    expect(rotatedDev.h).not.toBe(oldHash);
  });

  it('5번째 실패와 정답 동시 경합 목: 실패 먼저 커밋 -> 정답 423, 정답 먼저 -> 성공', async () => {
    const { db: dbA, store: storeA, createTx: txA } = makeMockDb({
      user: { ...baseUser, lock: { nd_fails: 19, nd_window_start: 1000 } },
      cred: baseCred,
    });
    // Fail commits first
    await decideLoginInTx(txA(), dbA, 'u1', {
      credVersionSeen: 1, hashOk: false, sourceKeys: { ip: 'ip:1', net: 'net:1' }, nowMs: 2000,
    });
    expect(storeA.user.lock.nd_locked_until).toBe(2000 + 60_000);
    const retryRes = await decideLoginInTx(txA(), dbA, 'u1', {
      credVersionSeen: 1, hashOk: true, sourceKeys: { ip: 'ip:1', net: 'net:1' }, nowMs: 2001,
    });
    expect(retryRes.status).toBe(423);

    // Correct commits first
    const { db: dbB, createTx: txB } = makeMockDb({
      user: { ...baseUser, lock: { nd_fails: 19, nd_window_start: 1000 } },
      cred: baseCred,
    });
    const okFirst = await decideLoginInTx(txB(), dbB, 'u1', {
      credVersionSeen: 1, hashOk: true, sourceKeys: { ip: 'ip:1', net: 'net:1' }, nowMs: 2000,
    });
    expect(okFirst.allowed).toBe(true);
  });
});
