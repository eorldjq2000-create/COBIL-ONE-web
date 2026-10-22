import crypto from 'crypto';
import { normalizeTrackingNo } from '@/lib/logistics/waybill/waybill';
import { parseMonth } from '@/lib/logistics/freightMonth';
import { loadParcelLedger } from '@/services/logistics/freightLedgerRead';
import { buildParcelCostDoc } from '@/services/logistics/freightLedgerWrite';
import { parseBillWorkbook } from '@/lib/logistics/freightBillSheet';
import { matchParcelBill, decideBillRow, type LedgerEntry, type UnmatchedReason } from '@/lib/logistics/freightMatch';

export interface ImportParcelBillInput { month: unknown; carrier: unknown; fileName: unknown; bytes: Buffer; }

export interface ImportParcelBillResult {
  matched: number;
  mismatched: Array<{ row: number; tracking: string; cost_id: string; ledger_amount: number; billed_amount: number }>;
  unmatched: Array<{ row: number; tracking: string; amount: number | null; reason: UnmatchedReason }>;
  rows_total: number;
  mismatched_total: number;
  unmatched_total: number;
  already_imported: boolean;
}

function err(msg: string, status: number, code?: string, details?: unknown) {
  const e = Object.assign(new Error(msg), { status, code });
  if (details !== undefined) Object.assign(e, { details });
  return e;
}

function sanitizeFileName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const lastSlash = Math.max(raw.lastIndexOf('/'), raw.lastIndexOf('\\'));
  const name = lastSlash >= 0 ? raw.slice(lastSlash + 1) : raw;
  return name.length > 100 ? name.slice(0, 100) : name;
}

export async function importParcelBill(
  db: any, cc: string, input: ImportParcelBillInput, actor: { uid: string; userData: any }, deps?: { now?: Date }
): Promise<ImportParcelBillResult> {
  const month = parseMonth(input.month);
  if (!month) throw err('유효하지 않은 정산월입니다.', 400, 'INVALID_MONTH');
  if (typeof input.carrier !== 'string') throw err('택배사는 필수입니다.', 400, 'CARRIER_REQUIRED');
  const carrier = input.carrier.trim();
  if (carrier.length === 0 || carrier.length > 30) throw err('택배사는 필수입니다.', 400, 'CARRIER_REQUIRED');

  const fileName = sanitizeFileName(input.fileName);
  if (!input.bytes || input.bytes.length === 0) throw err('파일 내용이 없습니다.', 400, 'INVALID_FILE');
  if (input.bytes.length > 2_097_152) throw err('파일 크기는 2MB 이하여야 합니다.', 413, 'FILE_TOO_LARGE');

  const now = deps && deps.now instanceof Date ? deps.now : new Date();
  const hash = crypto.createHash('sha256').update(month + '\n').update(input.bytes).digest('hex').slice(0, 32);

  const importRef = db.collection('Companies').doc(cc).collection('FreightBillImports').doc(hash);
  const existingSnap = await importRef.get();
  if (existingSnap.exists) {
    const d = existingSnap.data();
    return {
      matched: d.matched || 0, mismatched: d.mismatched_rows || [], unmatched: d.unmatched_rows || [],
      rows_total: d.rows_total || 0, mismatched_total: d.mismatched || 0, unmatched_total: d.unmatched_total || 0, already_imported: true,
    };
  }

  const closeRef = db.collection('Companies').doc(cc).collection('FreightMonthCloses').doc(month);
  if ((await closeRef.get()).exists) throw err('해당 월은 이미 마감되었습니다.', 409, 'MONTH_CLOSED');

  const parseRes = await parseBillWorkbook(input.bytes);
  if (!parseRes.ok) {
    if (parseRes.code === 'INVALID_FILE' || parseRes.code === 'NO_SHEET') throw err('유효하지 않은 엑셀 파일입니다.', 400, parseRes.code);
    if (parseRes.code === 'HEADER_NOT_FOUND') throw err('머리글 행을 찾을 수 없습니다.', 400, 'HEADER_NOT_FOUND', { headers: parseRes.headers || [] });
    throw err('데이터 행이 너무 많습니다 (최대 5,000줄).', 413, 'TOO_MANY_ROWS');
  }

  const { entries, truncated } = await loadParcelLedger(db, cc, month, actor);
  if (truncated) throw err('장부 데이터가 너무 많습니다.', 413, 'LEDGER_TOO_LARGE');

  const ledger: LedgerEntry[] = entries.map((e) => ({
    shipment_id: e.shipment_id, cost_id: `PARCEL_${e.shipment_id}`,
    amount: e.cost?.amount ?? null, tracking_norm: normalizeTrackingNo(e.tracking),
  }));

  const { apply, unmatched } = matchParcelBill(parseRes.rows, ledger);
  const unmatchedList = [...unmatched];
  const mismatchedList: ImportParcelBillResult['mismatched'] = [];
  let matchedCount = 0;

  for (let idx = 0; idx < apply.length; idx += 500) {
    const chunk = apply.slice(idx, idx + 500);
    await db.runTransaction(async (tx: any) => {
      if ((await tx.get(closeRef)).exists) throw err('해당 월은 이미 마감되었습니다.', 409, 'MONTH_CLOSED');

      const costRefs = chunk.map((c) => db.collection('Companies').doc(cc).collection('FreightCosts').doc(`PARCEL_${c.shipment_id}`));
      const costSnaps = await Promise.all(costRefs.map((r) => tx.get(r)));
      const missingIdx: number[] = [];
      costSnaps.forEach((s, i) => { if (!s.exists) missingIdx.push(i); });

      const shipRefs = missingIdx.map((i) => db.collection('Companies').doc(cc).collection('Shipments').doc(chunk[i].shipment_id));
      const shipSnaps = await Promise.all(shipRefs.map((r) => tx.get(r)));
      const shipMap = new Map<string, any>();
      missingIdx.forEach((ci, i) => { shipMap.set(chunk[ci].shipment_id, shipSnaps[i]); });

      for (let i = 0; i < chunk.length; i++) {
        const item = chunk[i];
        const costRef = costRefs[i];
        const cSnap = costSnaps[i];

        if (cSnap.exists) {
          const cData = cSnap.data();
          const curAmt = cData.amount !== undefined ? cData.amount : null;
          const dec = decideBillRow(curAmt, item.billed);
          const wasConf = cData.confirmed === true;
          const confirmed_by = dec.confirmed ? (wasConf && cData.confirmed_by ? cData.confirmed_by : actor.uid) : null;
          const confirmed_at = dec.confirmed ? (wasConf && cData.confirmed_at ? cData.confirmed_at : now) : null;
          tx.update(costRef, { amount: dec.amount, billed_amount: dec.billed_amount, confirmed: dec.confirmed, confirmed_by, confirmed_at, updated_at: now, updated_by: actor.uid });
          if (dec.kind === 'MATCHED') matchedCount++;
          else mismatchedList.push({ row: item.row, tracking: item.tracking, cost_id: item.cost_id, ledger_amount: dec.amount, billed_amount: dec.billed_amount });
        } else {
          const sSnap = shipMap.get(item.shipment_id);
          if (!sSnap || !sSnap.exists) {
            unmatchedList.push({ row: item.row, tracking: item.tracking, amount: item.billed, reason: 'NOT_FOUND' });
            continue;
          }
          const dec = decideBillRow(null, item.billed);
          const doc = buildParcelCostDoc(item.shipment_id, { id: sSnap.id, ...sSnap.data() }, {
            amount: dec.amount, billed_amount: dec.billed_amount, confirmed: dec.confirmed,
            confirmed_by: actor.uid, confirmed_at: now, settle_month: month, actor, now,
          });
          tx.create(costRef, doc);
          matchedCount++;
        }
      }
    });
  }

  unmatchedList.sort((a, b) => a.row - b.row);
  mismatchedList.sort((a, b) => a.row - b.row);

  let alreadyImported = false;
  let savedData: any = null;
  await db.runTransaction(async (tx: any) => {
    const snap = await tx.get(importRef);
    if (snap.exists) {
      alreadyImported = true;
      savedData = snap.data();
      return;
    }
    tx.create(importRef, {
      settle_month: month, file_name: fileName, carrier_name: carrier, rows_total: parseRes.rows.length,
      matched: matchedCount, mismatched: mismatchedList.length, unmatched_total: unmatchedList.length,
      unmatched_rows: unmatchedList.slice(0, 500), mismatched_rows: mismatchedList.slice(0, 500),
      created_at: now, created_by: actor.uid,
    });
  });

  if (alreadyImported && savedData) {
    return {
      matched: savedData.matched || 0, mismatched: savedData.mismatched_rows || [], unmatched: savedData.unmatched_rows || [],
      rows_total: savedData.rows_total || 0, mismatched_total: savedData.mismatched || 0, unmatched_total: savedData.unmatched_total || 0, already_imported: true,
    };
  }

  return {
    matched: matchedCount, mismatched: mismatchedList.slice(0, 500), unmatched: unmatchedList.slice(0, 500),
    rows_total: parseRes.rows.length, mismatched_total: mismatchedList.length, unmatched_total: unmatchedList.length, already_imported: false,
  };
}
