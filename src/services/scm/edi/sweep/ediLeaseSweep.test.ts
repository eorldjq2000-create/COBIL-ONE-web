import { describe, it, expect } from 'vitest';
import { createSweepDb } from './testing/sweepFakeDb';
import { sweepExpiredSendLeases } from './ediLeaseSweep';

describe('ediLeaseSweep', () => {
  it('정상: SENDING 만료 문서와 출하 edi_856을 FAILED로 처리하고 attempts는 불변이어야 한다', async () => {
    const now = 100_000;
    const nowFn = () => now;
    const db = createSweepDb({
      'Companies/C1/EdiDocuments/DOC1': {
        status: 'SENDING',
        lease_until: now - 1,
        attempts: 2,
        shipment_id: 'S1',
      },
      'Companies/C1/Shipments/S1': {
        edi_856: { doc_id: 'DOC1', status: 'SENDING' },
      },
    });

    const res = await sweepExpiredSendLeases(db, {
      nowMs: now,
      deadlineMs: now + 9000,
      limit: 50,
      nowFn,
    });

    expect(res).toEqual({ step: 'lease', ok: true, processed: 1, skipped: 0 });
    const doc = (await db.collection('Companies').doc('C1').collection('EdiDocuments').doc('DOC1').get()).data();
    expect(doc.status).toBe('FAILED');
    expect(doc.last_error).toEqual({ code: 'LEASE_EXPIRED', message: 'LEASE_EXPIRED' });
    expect(doc.attempts).toBe(2);
    expect(doc.updated_by).toBe('system:edi-sweep');
    expect(doc.updated_at).toBe(now);

    const ship = (await db.collection('Companies').doc('C1').collection('Shipments').doc('S1').get()).data();
    expect(ship.edi_856.status).toBe('FAILED');
    expect(ship.edi_856.at).toBe(now);
    expect(ship.updated_at).toBe(now);
    expect(db.writes.length).toBe(2);
  });

  it('경계: lease_until = now-1 및 now는 처리되고 now+1은 쓰기 0회여야 한다', async () => {
    const now = 100_000;
    const nowFn = () => now;
    const db1 = createSweepDb({
      'Companies/C1/EdiDocuments/D1': { status: 'SENDING', lease_until: now - 1 },
      'Companies/C1/EdiDocuments/D2': { status: 'SENDING', lease_until: now },
    });
    const res1 = await sweepExpiredSendLeases(db1, { nowMs: now, deadlineMs: now + 9000, limit: 50, nowFn });
    expect(res1.processed).toBe(2);
    expect(db1.writes.length).toBe(2);

    const db2 = createSweepDb({
      'Companies/C1/EdiDocuments/D3': { status: 'SENDING', lease_until: now + 1 },
    });
    const res2 = await sweepExpiredSendLeases(db2, { nowMs: now, deadlineMs: now + 9000, limit: 50, nowFn });
    expect(res2.processed).toBe(0);
    expect(db2.writes.length).toBe(0);
  });

  it('상태가 SENT, FAILED, GENERATED인 과거 lease 문서는 쓰기 0회여야 한다', async () => {
    const now = 100_000;
    const nowFn = () => now;
    const db = createSweepDb({
      'Companies/C1/EdiDocuments/D1': { status: 'SENT', lease_until: now - 500 },
      'Companies/C1/EdiDocuments/D2': { status: 'FAILED', lease_until: now - 500 },
      'Companies/C1/EdiDocuments/D3': { status: 'GENERATED', lease_until: now - 500 },
    });
    const res = await sweepExpiredSendLeases(db, { nowMs: now, deadlineMs: now + 9000, limit: 50, nowFn });
    expect(res.processed).toBe(0);
    expect(db.writes.length).toBe(0);
  });

  it('변형: 비정상 lease_until, 출하 없음, doc_id 불일치, 회사 외 경로 처리', async () => {
    const now = 100_000;
    const nowFn = () => now;
    const dbTypes = createSweepDb({
      'Companies/C1/EdiDocuments/D1': { status: 'SENDING', lease_until: '1000' },
      'Companies/C1/EdiDocuments/D2': { status: 'SENDING', lease_until: new Date() },
      'Companies/C1/EdiDocuments/D3': { status: 'SENDING', lease_until: null },
      'Companies/C1/EdiDocuments/D4': { status: 'SENDING' },
    });
    const resTypes = await sweepExpiredSendLeases(dbTypes, { nowMs: now, deadlineMs: now + 9000, limit: 50, nowFn });
    expect(resTypes.processed).toBe(0);
    expect(dbTypes.writes.length).toBe(0);

    const dbNoShip = createSweepDb({
      'Companies/C1/EdiDocuments/D1': { status: 'SENDING', lease_until: now - 500 },
      'Companies/C1/EdiDocuments/D2': { status: 'SENDING', lease_until: now - 500, shipment_id: 'MISSING' },
      'Companies/C1/EdiDocuments/D3': { status: 'SENDING', lease_until: now - 500, shipment_id: 'S3' },
      'Companies/C1/Shipments/S3': { edi_856: { doc_id: 'DIFF' } },
    });
    const resNoShip = await sweepExpiredSendLeases(dbNoShip, { nowMs: now, deadlineMs: now + 9000, limit: 50, nowFn });
    expect(resNoShip.processed).toBe(3);
    const shipS3 = (await dbNoShip.collection('Companies').doc('C1').collection('Shipments').doc('S3').get()).data();
    expect(shipS3.edi_856.doc_id).toBe('DIFF');
    expect(shipS3.edi_856.status).toBeUndefined();

    const dbOther = createSweepDb({
      'Other/x/EdiDocuments/D1': { status: 'SENDING', lease_until: now - 500 },
    });
    const resOther = await sweepExpiredSendLeases(dbOther, { nowMs: now, deadlineMs: now + 9000, limit: 50, nowFn });
    expect(resOther.processed).toBe(0);
    expect(resOther.skipped).toBe(1);
    expect(dbOther.writes.length).toBe(0);
  });

  it('경합: 쿼리 후 SENT로 변경되거나 미래로 갱신되면 쓰기 0회 및 skipped 1이어야 한다', async () => {
    const now = 100_000;
    const nowFn = () => now;
    const db1 = createSweepDb({
      'Companies/C1/EdiDocuments/D1': { status: 'SENDING', lease_until: now - 500 },
    });
    db1.onAfterQuery(() => {
      db1._docs.get('Companies/C1/EdiDocuments/D1').status = 'SENT';
    });
    const res1 = await sweepExpiredSendLeases(db1, { nowMs: now, deadlineMs: now + 9000, limit: 50, nowFn });
    expect(res1.processed).toBe(0);
    expect(res1.skipped).toBe(1);
    expect(db1.writes.length).toBe(0);

    const db2 = createSweepDb({
      'Companies/C1/EdiDocuments/D2': { status: 'SENDING', lease_until: now - 500 },
    });
    db2.onAfterQuery(() => {
      db2._docs.get('Companies/C1/EdiDocuments/D2').lease_until = now + 5000;
    });
    const res2 = await sweepExpiredSendLeases(db2, { nowMs: now, deadlineMs: now + 9000, limit: 50, nowFn });
    expect(res2.processed).toBe(0);
    expect(res2.skipped).toBe(1);
    expect(db2.writes.length).toBe(0);
  });

  it('limit: 51건 중 limit 50이면 processed 50이어야 한다', async () => {
    const now = 100_000;
    const nowFn = () => now;
    const init: Record<string, any> = {};
    for (let i = 1; i <= 51; i++) {
      init[`Companies/C1/EdiDocuments/DOC_${i}`] = { status: 'SENDING', lease_until: now - 500 + i };
    }
    const db = createSweepDb(init);
    const res = await sweepExpiredSendLeases(db, { nowMs: now, deadlineMs: now + 9000, limit: 50, nowFn });
    expect(res.processed).toBe(50);
  });

  it('deadline 초과 시 다음 항목을 시작하지 않아야 한다', async () => {
    const now = 100_000;
    const db = createSweepDb({
      'Companies/C1/EdiDocuments/D1': { status: 'SENDING', lease_until: now - 500 },
      'Companies/C1/EdiDocuments/D2': { status: 'SENDING', lease_until: now - 400 },
    });
    let calls = 0;
    const nowFn = () => {
      calls++;
      return calls === 1 ? now : now + 5000;
    };
    const res = await sweepExpiredSendLeases(db, { nowMs: now, deadlineMs: now + 4000, limit: 50, nowFn });
    expect(res.processed).toBe(1);
  });

  it('한 항목 트랜잭션 예외 시 다음 항목은 정상 처리되어야 한다', async () => {
    const now = 100_000;
    const nowFn = () => now;
    const db = createSweepDb({
      'Companies/C1/EdiDocuments/D1': { status: 'SENDING', lease_until: now - 500 },
      'Companies/C1/EdiDocuments/D2': { status: 'SENDING', lease_until: now - 400 },
    });
    const origRunTx = db.runTransaction.bind(db);
    let count = 0;
    db.runTransaction = async (cb: any) => {
      count++;
      if (count === 1) throw new Error('DB timeout');
      return origRunTx(cb);
    };
    const res = await sweepExpiredSendLeases(db, { nowMs: now, deadlineMs: now + 9000, limit: 50, nowFn });
    expect(res.processed).toBe(1);
    expect(res.skipped).toBe(1);
  });
});
