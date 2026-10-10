import { describe, it, expect } from 'vitest';
import { createSweepDb } from './testing/sweepFakeDb';
import { sweepExpiredRaw } from './ediRawExpirySweep';
import { projectEdiDocument } from '../ediDocumentProjection';

describe('ediRawExpirySweep', () => {
  it('정상: 원문이 있으면 삭제하고 문서에 EXPIRED 표기 및 메타는 불변이어야 한다', async () => {
    const now = 100_000;
    const nowFn = () => now;
    const db = createSweepDb({
      'Companies/C1/EdiDocuments/DOC1': {
        status: 'DRAFTED',
        raw_expires_at: now - 1,
        payload_sha256: 'abc123hash',
        payload_bytes: 120,
        control_no: '000001',
      },
      'Companies/C1/EdiDocuments/DOC1/Payload/raw': { content: 'raw-data' },
    });

    const res = await sweepExpiredRaw(db, { nowMs: now, deadlineMs: now + 9000, limit: 100, nowFn });
    expect(res).toEqual({ step: 'raw', ok: true, processed: 1, skipped: 0 });

    const rawSnap = await db.collection('Companies').doc('C1').collection('EdiDocuments').doc('DOC1').collection('Payload').doc('raw').get();
    expect(rawSnap.exists).toBe(false);

    const doc = (await db.collection('Companies').doc('C1').collection('EdiDocuments').doc('DOC1').get()).data();
    expect(doc.raw_purged_at).toBe(now);
    expect(doc.raw_purge_type).toBe('EXPIRED');
    expect(doc.raw_expires_at).toBeNull();
    expect(doc.updated_at).toBe(now);
    expect(doc.updated_by).toBe('system:edi-sweep');
    expect(doc.payload_sha256).toBe('abc123hash');
    expect(doc.payload_bytes).toBe(120);
    expect(doc.control_no).toBe('000001');

    const proj = projectEdiDocument(doc);
    expect(proj.raw_purge_type).toBe('EXPIRED');
    expect(proj.raw_purged_at).toBe(now);
    expect(db.writes.filter((w: any) => w.type === 'delete')).toHaveLength(1);
  });

  it('경계: now-1과 now는 처리되고 now+1은 쓰기 0회여야 한다', async () => {
    const now = 100_000;
    const nowFn = () => now;
    const db1 = createSweepDb({
      'Companies/C1/EdiDocuments/D1': { status: 'PARSED', raw_expires_at: now - 1 },
      'Companies/C1/EdiDocuments/D2': { status: 'PARSED', raw_expires_at: now },
    });
    const res1 = await sweepExpiredRaw(db1, { nowMs: now, deadlineMs: now + 9000, limit: 100, nowFn });
    expect(res1.processed).toBe(2);
    expect(db1.writes.length).toBe(2);

    const db2 = createSweepDb({
      'Companies/C1/EdiDocuments/D3': { status: 'PARSED', raw_expires_at: now + 1 },
    });
    const res2 = await sweepExpiredRaw(db2, { nowMs: now, deadlineMs: now + 9000, limit: 100, nowFn });
    expect(res2.processed).toBe(0);
    expect(db2.writes.length).toBe(0);
  });

  it('raw_expires_at이 null, 없음, 문자열이면 걸리지 않고 쓰기 0회여야 한다', async () => {
    const now = 100_000;
    const nowFn = () => now;
    const db = createSweepDb({
      'Companies/C1/EdiDocuments/D1': { status: 'PARSED', raw_expires_at: null },
      'Companies/C1/EdiDocuments/D2': { status: 'PARSED' },
      'Companies/C1/EdiDocuments/D3': { status: 'PARSED', raw_expires_at: '1000' },
    });
    const res = await sweepExpiredRaw(db, { nowMs: now, deadlineMs: now + 9000, limit: 100, nowFn });
    expect(res.processed).toBe(0);
    expect(db.writes.length).toBe(0);
  });

  it('이미 raw_purged_at이 있거나 수동 삭제(MANUAL)된 문서는 쓰기 0회여야 한다', async () => {
    const now = 100_000;
    const nowFn = () => now;
    const db = createSweepDb({
      'Companies/C1/EdiDocuments/D1': { status: 'PARSED', raw_expires_at: now - 10, raw_purged_at: now - 5 },
      'Companies/C1/EdiDocuments/D2': { status: 'PARSED', raw_expires_at: null, raw_purged_at: now - 20, raw_purge_type: 'MANUAL' },
    });
    const res = await sweepExpiredRaw(db, { nowMs: now, deadlineMs: now + 9000, limit: 100, nowFn });
    expect(res.processed).toBe(0);
    expect(db.writes.length).toBe(0);
  });

  it('원문 문서가 없어도 표시는 EXPIRED로 업데이트되고 delete는 0회여야 한다', async () => {
    const now = 100_000;
    const nowFn = () => now;
    const db = createSweepDb({
      'Companies/C1/EdiDocuments/D1': { status: 'PARSED', raw_expires_at: now - 1 },
    });
    const res = await sweepExpiredRaw(db, { nowMs: now, deadlineMs: now + 9000, limit: 100, nowFn });
    expect(res.processed).toBe(1);
    expect(db.writes.filter((w: any) => w.type === 'delete')).toHaveLength(0);
    const doc = (await db.collection('Companies').doc('C1').collection('EdiDocuments').doc('D1').get()).data();
    expect(doc.raw_purge_type).toBe('EXPIRED');
  });

  it('status가 SENDING 또는 CONFIRMING이면 건너뛰고 쓰기 0회여야 한다', async () => {
    const now = 100_000;
    const nowFn = () => now;
    const db = createSweepDb({
      'Companies/C1/EdiDocuments/D1': { status: 'SENDING', raw_expires_at: now - 1 },
      'Companies/C1/EdiDocuments/D2': { status: 'CONFIRMING', raw_expires_at: now - 1 },
    });
    const res = await sweepExpiredRaw(db, { nowMs: now, deadlineMs: now + 9000, limit: 100, nowFn });
    expect(res.processed).toBe(0);
    expect(res.skipped).toBe(2);
    expect(db.writes.length).toBe(0);
  });

  it('경합: 쿼리 후 수동 삭제되면 쓰기 0회여야 한다', async () => {
    const now = 100_000;
    const nowFn = () => now;
    const db = createSweepDb({
      'Companies/C1/EdiDocuments/D1': { status: 'PARSED', raw_expires_at: now - 1 },
    });
    db.onAfterQuery(() => {
      const cur = db._docs.get('Companies/C1/EdiDocuments/D1');
      cur.raw_purged_at = now;
      cur.raw_purge_type = 'MANUAL';
      cur.raw_expires_at = null;
    });
    const res = await sweepExpiredRaw(db, { nowMs: now, deadlineMs: now + 9000, limit: 100, nowFn });
    expect(res.processed).toBe(0);
    expect(res.skipped).toBe(1);
    expect(db.writes.length).toBe(0);
  });

  it('limit: 101건 대상 중 limit 100이면 100건만 처리해야 한다', async () => {
    const now = 100_000;
    const nowFn = () => now;
    const init: Record<string, any> = {};
    for (let i = 1; i <= 101; i++) {
      init[`Companies/C1/EdiDocuments/D_${i}`] = { status: 'PARSED', raw_expires_at: now - 500 + i };
    }
    const db = createSweepDb(init);
    const res = await sweepExpiredRaw(db, { nowMs: now, deadlineMs: now + 9000, limit: 100, nowFn });
    expect(res.processed).toBe(100);
  });

  it('변형: 만료 직전 1ms, 다른 회사 문서 혼합, 같은 회사 2건 연속 처리', async () => {
    const now = 100_000;
    const nowFn = () => now;
    const dbBefore1ms = createSweepDb({
      'Companies/C1/EdiDocuments/D1': { status: 'PARSED', raw_expires_at: now + 1 },
    });
    const res1 = await sweepExpiredRaw(dbBefore1ms, { nowMs: now, deadlineMs: now + 9000, limit: 100, nowFn });
    expect(res1.processed).toBe(0);
    expect(dbBefore1ms.writes.length).toBe(0);

    const dbMixed = createSweepDb({
      'Companies/C1/EdiDocuments/D1': { status: 'PARSED', raw_expires_at: now - 1 },
      'Companies/C2/EdiDocuments/D2': { status: 'PARSED', raw_expires_at: now - 2 },
    });
    const res2 = await sweepExpiredRaw(dbMixed, { nowMs: now, deadlineMs: now + 9000, limit: 100, nowFn });
    expect(res2.processed).toBe(2);

    const dbConsecutive = createSweepDb({
      'Companies/C1/EdiDocuments/D1': { status: 'PARSED', raw_expires_at: now - 2 },
      'Companies/C1/EdiDocuments/D2': { status: 'PARSED', raw_expires_at: now - 1 },
    });
    const res3 = await sweepExpiredRaw(dbConsecutive, { nowMs: now, deadlineMs: now + 9000, limit: 100, nowFn });
    expect(res3.processed).toBe(2);
  });
});
