import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createFakeDb } from '@/lib/billing/testing/fakeDb';
import { hashDriverToken } from '@/lib/dispatch/driverLinkToken';
import { linkExpiresAt, linkAccessScope } from '@/lib/dispatch/driverLinkExpiry';
import {
  createDriverLinkInTx,
  readDriverLinkInTx,
  revokeDriverLinkInTx,
} from './driverLinks';

describe('driverLinks transaction helpers', () => {
  const baseInput = {
    cc: 'cobil',
    sheetId: 'sheet_001',
    date: '2026-10-09',
    driverName: '김기사',
    driverPhone: '01011112222',
    uid: 'u_mgr',
    nowMs: new Date('2026-10-09T08:00:00+09:00').getTime(),
  };

  it('createDriverLinkInTx: 문서 생성, 토큰 해시 일치, 평문 토큰 미저장', async () => {
    const db = createFakeDb();
    let createdToken = '';
    let createdLinkId = '';

    await db.runTransaction(async (tx) => {
      const { linkId, token } = createDriverLinkInTx(tx, db, baseInput);
      createdLinkId = linkId;
      createdToken = token;
    });

    const snap = await db.collection('DriverLinks').doc(createdLinkId).get();
    expect(snap.exists).toBe(true);
    const data = snap.data();

    const expectedExpiry = linkExpiresAt('2026-10-09');
    expect(expectedExpiry).toBe(new Date('2026-10-10T14:59:59.999Z').getTime());
    expect(data.expires_at).toBe(expectedExpiry);
    expect(data.token_hash).toBe(hashDriverToken(createdToken));

    // 전체 DB 덤프에 평문 token 문자열이 없음을 단언
    const rawDump = JSON.stringify(data);
    expect(rawDump).not.toContain(createdToken);

    // SEC-1a 순수 함수 linkAccessScope 연결 검증
    expect(linkAccessScope(data as any, baseInput.nowMs)).toBe('FULL');
  });

  it('동일 linkId로 두 번 create 시도시 실패 및 원본 보존', async () => {
    const db = createFakeDb();
    let firstLinkId = '';

    await db.runTransaction(async (tx) => {
      const { linkId } = createDriverLinkInTx(tx, db, baseInput);
      firstLinkId = linkId;
    });

    const tokenMod = await import('@/lib/dispatch/driverLinkToken');
    const spy = vi.spyOn(tokenMod, 'generateDriverLinkToken').mockReturnValue({
      linkId: firstLinkId,
      secret: 'fixed_sec',
      token: `drv_${firstLinkId}_fixed_sec`,
    });

    await expect(
      db.runTransaction(async (tx) => {
        createDriverLinkInTx(tx, db, baseInput);
      })
    ).rejects.toThrow();

    const snap = await db.collection('DriverLinks').doc(firstLinkId).get();
    expect(snap.exists).toBe(true);
    spy.mockRestore();
  });

  it('readDriverLinkInTx: 없는 링크 조회시 500 LINK_MISSING throw', async () => {
    const db = createFakeDb();
    await expect(
      db.runTransaction(async (tx) => {
        await readDriverLinkInTx(tx, db, 'non_existent_id');
      })
    ).rejects.toMatchObject({ status: 500, code: 'LINK_MISSING' });
  });

  it('revokeDriverLinkInTx: 회수 필드 갱신 및 멱등성 검증', async () => {
    const db = createFakeDb();
    let linkId = '';

    await db.runTransaction(async (tx) => {
      const res = createDriverLinkInTx(tx, db, baseInput);
      linkId = res.linkId;
    });

    // 1차 회수
    await db.runTransaction(async (tx) => {
      const link = await readDriverLinkInTx(tx, db, linkId);
      revokeDriverLinkInTx(tx, link, { reason: 'REISSUE', uid: 'u_mgr2', nowMs: 1700000100 });
    });

    let snap = await db.collection('DriverLinks').doc(linkId).get();
    let data = snap.data();
    expect(data.state).toBe('REVOKED');
    expect(data.revoked_reason).toBe('REISSUE');
    expect(data.revoked_by).toBe('u_mgr2');
    expect(data.pre_epoch).toBe(1);
    expect(data.otp_hash).toBeNull();
    expect(data.session_hash).toBeNull();
    expect(linkAccessScope(data as any, 1700000100)).toBe('NONE');

    // 2차 회수 (이미 REVOKED 상태에서 멱등 재회수)
    await db.runTransaction(async (tx) => {
      const link = await readDriverLinkInTx(tx, db, linkId);
      revokeDriverLinkInTx(tx, link, { reason: 'CANCEL', uid: 'u_mgr3', nowMs: 1700000200 });
    });

    snap = await db.collection('DriverLinks').doc(linkId).get();
    data = snap.data();
    expect(data.revoked_reason).toBe('CANCEL');
    expect(data.pre_epoch).toBe(2);
  });

  it('엄격 트랜잭션 검증: read -> revoke -> create 순서 통과, create 뒤 read 시도시 거부', async () => {
    const db = createFakeDb();
    let oldLinkId = '';

    await db.runTransaction(async (tx) => {
      const res = createDriverLinkInTx(tx, db, baseInput);
      oldLinkId = res.linkId;
    });

    // 통과 케이스: 읽기(read) -> 쓰기(revoke) -> 쓰기(create)
    await db.runTransaction(async (tx) => {
      const oldLink = await readDriverLinkInTx(tx, db, oldLinkId);
      revokeDriverLinkInTx(tx, oldLink, { reason: 'REISSUE', uid: 'u_mgr', nowMs: baseInput.nowMs + 1000 });
      createDriverLinkInTx(tx, db, baseInput);
    });

    // 실패 케이스: 쓰기(create) 후 읽기(read) 호출 시 strictTx 가 거부
    await expect(
      db.runTransaction(async (tx) => {
        createDriverLinkInTx(tx, db, baseInput);
        await readDriverLinkInTx(tx, db, oldLinkId);
      })
    ).rejects.toThrow();
  });
});
