import { describe, it, expect } from 'vitest';
import ExcelJS from 'exceljs';
import { createFreightFakeDb } from './testing/freightFakeDb';
import { importParcelBill } from './freightBillImport';

async function makeXlsx(rows: Array<[any, any]>): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const s = wb.addWorksheet('Sheet1');
  s.addRow(['운송장번호', '청구금액']);
  for (const r of rows) s.addRow(r);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const ACTOR = { uid: 'user-1', userData: { company_code: 'CC1', role: 'admin' } };
const CC = 'CC1';
const MONTH = '2026-10';

describe('freightBillImport', () => {
  it('정상 맞춤(일치/불일치/null/신규/확인보존/해제)을 검증한다', async () => {
    const prevDate = new Date('2026-10-01T00:00:00Z');
    const db = createFreightFakeDb({
      [`Companies/${CC}/Shipments/s1`]: { tracking_number: '1234567890', shipped_at: new Date('2026-10-05T00:00:00Z'), carrier_name: 'CJ' },
      [`Companies/${CC}/FreightCosts/PARCEL_s1`]: { shipment_id: 's1', amount: 5000, confirmed: true, confirmed_by: 'prev-user', confirmed_at: prevDate, settle_month: MONTH },
      [`Companies/${CC}/Shipments/s2`]: { tracking_number: '2234567890', shipped_at: new Date('2026-10-06T00:00:00Z'), carrier_name: 'CJ' },
      [`Companies/${CC}/FreightCosts/PARCEL_s2`]: { shipment_id: 's2', amount: 5000, confirmed: true, confirmed_by: 'prev-user', confirmed_at: prevDate, settle_month: MONTH },
      [`Companies/${CC}/Shipments/s3`]: { tracking_number: '3234567890', shipped_at: new Date('2026-10-07T00:00:00Z'), carrier_name: 'CJ' },
      [`Companies/${CC}/FreightCosts/PARCEL_s3`]: { shipment_id: 's3', amount: null, confirmed: false, settle_month: MONTH },
      [`Companies/${CC}/Shipments/s4`]: { tracking_number: '4234567890', shipped_at: new Date('2026-10-08T00:00:00Z'), carrier_name: 'CJ' },
    });

    const bytes = await makeXlsx([
      ['1234567890', 5000], // matched & confirmed 불변
      ['2234567890', 5100], // mismatched -> unconfirm
      ['3234567890', 4000], // null -> matched & confirm
      ['4234567890', 3500], // no cost doc -> create PARCEL_s4
    ]);

    const res = await importParcelBill(db, CC, { month: MONTH, carrier: 'CJ', fileName: 'test.xlsx', bytes }, ACTOR);
    expect(res.matched).toBe(3);
    expect(res.mismatched_total).toBe(1);
    expect(res.mismatched[0]).toMatchObject({ cost_id: 'PARCEL_s2', ledger_amount: 5000, billed_amount: 5100 });

    const c1 = db.store.get(`Companies/${CC}/FreightCosts/PARCEL_s1`);
    expect(c1.confirmed).toBe(true);
    expect(c1.confirmed_by).toBe('prev-user');
    expect(c1.confirmed_at).toEqual(prevDate);

    const c2 = db.store.get(`Companies/${CC}/FreightCosts/PARCEL_s2`);
    expect(c2.confirmed).toBe(false);
    expect(c2.confirmed_by).toBeNull();
    expect(c2.confirmed_at).toBeNull();

    const c3 = db.store.get(`Companies/${CC}/FreightCosts/PARCEL_s3`);
    expect(c3.amount).toBe(4000);
    expect(c3.confirmed).toBe(true);

    const c4 = db.store.get(`Companies/${CC}/FreightCosts/PARCEL_s4`);
    expect(c4).toBeDefined();
    expect(c4.amount).toBe(3500);
    expect(c4.confirmed).toBe(true);
    Object.values(c4).forEach((v) => expect(v).not.toBeUndefined());
  });

  it('못찾음·중복·금액오류·송장오류 행은 장부 쓰기 없이 unmatched로 분류된다', async () => {
    const db = createFreightFakeDb();
    const bytes = await makeXlsx([
      ['111', 3000], // BAD_TRACKING
      ['1234567890', 'invalid'], // BAD_AMOUNT
      ['2234567890', 3000], // DUPLICATE (1)
      ['2234-5678-90', 3000], // DUPLICATE (2)
      ['3234567890', 3000], // NOT_FOUND
    ]);

    const initialWrites = db.writes.length;
    const res = await importParcelBill(db, CC, { month: MONTH, carrier: 'CJ', fileName: 'err.xlsx', bytes }, ACTOR);
    expect(res.matched).toBe(0);
    expect(res.unmatched_total).toBe(5);
    expect(res.unmatched.map((u) => u.reason)).toEqual(['BAD_TRACKING', 'BAD_AMOUNT', 'DUPLICATE', 'DUPLICATE', 'NOT_FOUND']);

    const costWrites = db.writes.slice(initialWrites).filter((w: any) => w.path.includes('FreightCosts'));
    expect(costWrites).toHaveLength(0);
  });

  it('멱등성: 동일 파일 2회 업로드 시 쓰기 0건 및 already_imported true', async () => {
    const db = createFreightFakeDb({
      [`Companies/${CC}/Shipments/s1`]: { tracking_number: '1234567890', shipped_at: new Date('2026-10-05T00:00:00Z'), carrier_name: 'CJ' },
      [`Companies/${CC}/FreightCosts/PARCEL_s1`]: { shipment_id: 's1', amount: 5000, confirmed: false, settle_month: MONTH },
    });
    const bytes = await makeXlsx([['1234567890', 5000]]);

    const res1 = await importParcelBill(db, CC, { month: MONTH, carrier: 'CJ', fileName: 'b.xlsx', bytes }, ACTOR);
    expect(res1.already_imported).toBe(false);

    const writesAfter1 = db.writes.length;
    const res2 = await importParcelBill(db, CC, { month: MONTH, carrier: 'CJ', fileName: 'b.xlsx', bytes }, ACTOR);
    expect(res2.already_imported).toBe(true);
    expect(res2.matched).toBe(res1.matched);
    expect(db.writes.length).toBe(writesAfter1);
  });

  it('마감월(MONTH_CLOSED) 및 유효성 검증 실패 시 쓰기 0건으로 거부된다', async () => {
    const db = createFreightFakeDb({
      [`Companies/${CC}/FreightMonthCloses/${MONTH}`]: { closed_at: new Date() },
    });
    const bytes = await makeXlsx([['1234567890', 5000]]);

    await expect(importParcelBill(db, CC, { month: MONTH, carrier: 'CJ', fileName: 'a.xlsx', bytes }, ACTOR))
      .rejects.toThrow('해당 월은 이미 마감되었습니다.');
    expect(db.writes.length).toBe(0);

    const db2 = createFreightFakeDb();
    await expect(importParcelBill(db2, CC, { month: '2026-13', carrier: 'CJ', fileName: 'a.xlsx', bytes }, ACTOR))
      .rejects.toThrow('유효하지 않은 정산월입니다.');
    await expect(importParcelBill(db2, CC, { month: MONTH, carrier: ' ', fileName: 'a.xlsx', bytes }, ACTOR))
      .rejects.toThrow('택배사는 필수입니다.');
    await expect(importParcelBill(db2, CC, { month: MONTH, carrier: 'a'.repeat(31), fileName: 'a.xlsx', bytes }, ACTOR))
      .rejects.toThrow('택배사는 필수입니다.');
    await expect(importParcelBill(db2, CC, { month: MONTH, carrier: 'CJ', fileName: 'a.xlsx', bytes: Buffer.alloc(0) }, ACTOR))
      .rejects.toThrow('파일 내용이 없습니다.');
    await expect(importParcelBill(db2, CC, { month: MONTH, carrier: 'CJ', fileName: 'a.xlsx', bytes: Buffer.alloc(2097153) }, ACTOR))
      .rejects.toThrow('파일 크기는 2MB 이하여야 합니다.');
    expect(db2.writes.length).toBe(0);
  });

  it('fileName 정제(경로 구분자 제거 및 100자 절삭)를 확인한다', async () => {
    const db = createFreightFakeDb();
    const bytes = await makeXlsx([]);
    const longName = 'C:\\nested\\path\\' + 'a'.repeat(120) + '.xlsx';
    await importParcelBill(db, CC, { month: MONTH, carrier: 'CJ', fileName: longName, bytes }, ACTOR);

    const importDocs = Array.from(db.store.entries()).filter(([k]) => k.includes('FreightBillImports'));
    expect(importDocs.length).toBe(1);
    const savedName = importDocs[0][1].file_name;
    expect(savedName.length).toBe(100);
    expect(savedName.includes('\\')).toBe(false);
  });

  it('동시 경합 실행(Promise.all) 시 일관성 있게 1회 기록된다', async () => {
    const db = createFreightFakeDb({
      [`Companies/${CC}/Shipments/s1`]: { tracking_number: '1234567890', shipped_at: new Date('2026-10-05T00:00:00Z'), carrier_name: 'CJ' },
      [`Companies/${CC}/FreightCosts/PARCEL_s1`]: { shipment_id: 's1', amount: 5000, confirmed: false, settle_month: MONTH },
    });
    const bytes = await makeXlsx([['1234567890', 5000]]);

    const [r1, r2] = await Promise.all([
      importParcelBill(db, CC, { month: MONTH, carrier: 'CJ', fileName: 'race.xlsx', bytes }, ACTOR),
      importParcelBill(db, CC, { month: MONTH, carrier: 'CJ', fileName: 'race.xlsx', bytes }, ACTOR),
    ]);

    expect([r1.already_imported, r2.already_imported].sort()).toEqual([false, true]);
    const imports = Array.from(db.store.keys()).filter((k) => k.includes('FreightBillImports'));
    expect(imports.length).toBe(1);
  });
});
