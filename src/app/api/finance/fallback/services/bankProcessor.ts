import { db } from '@/lib/firebaseAdmin';
import ExcelJS from 'exceljs';
import { worksheetToJson } from '@/lib/excel/exceljsRead';
import { normalizeBankRow } from '@/lib/bank/bankRowNormalize';
import { detectHeaderRow, remapRow } from '@/lib/bank/bankLayoutDetect';
import { MAX_ROWS, MAX_SHEETS, BATCH_CHUNK_SIZE, FallbackProcessingError } from '../types';

export interface ProcessBankOptions {
  userCompanyCode: string;
  buffer: Buffer;
  provider: string;
  objectKey: string;
  hash: string;
  timestamp: string;
  fileName: string;
  account_id?: string;
  accountId?: string;
  updateBalance?: boolean;
}

export async function processBankFallback({
  userCompanyCode, buffer, provider, objectKey, hash: _hash, timestamp, fileName,
  account_id, accountId, updateBalance = true,
}: ProcessBankOptions) {
  const targetAccountId = (account_id || accountId || '').trim();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as Parameters<typeof workbook.xlsx.load>[0]);
  if (workbook.worksheets.length > MAX_SHEETS) throw new Error(`과도한 시트 개수입니다 (최대 ${MAX_SHEETS}개 허용).`);
  const worksheet = workbook.worksheets[0];
  if (!worksheet) throw new Error(`PARSE_EMPTY: [${fileName}] 파일에 시트가 존재하지 않습니다.`);
  const scanRows: unknown[][] = [];
  const maxScan = Math.min(worksheet.rowCount || 30, 30);
  for (let r = 1; r <= maxScan; r++) {
    const v = worksheet.getRow(r).values;
    scanRows.push(Array.isArray(v) ? v.slice(1) : []);
  }
  const detectedHeaderRow = detectHeaderRow(scanRows);
  const headerRow = detectedHeaderRow ?? 1;
  const rawRows: Record<string, unknown>[] = detectedHeaderRow
    ? worksheetToJson(worksheet, { headerRowIndex: detectedHeaderRow })
    : worksheetToJson(worksheet);
  const jsonRows: Record<string, unknown>[] = rawRows.map((r) => remapRow(r));
  if (jsonRows.length > MAX_ROWS) throw new Error(`처리 가능한 최대 행 수를 초과했습니다 (최대 ${MAX_ROWS}행 허용).`);

  const fingerprintMap = new Map<string, number>();
  const failedRows: Array<{ rowNumber: number; rowIndex: number; reason: string }> = [];
  let invalidDateCount = 0;
  let duplicateOccurrenceCount = 0;

  // 1. account_id가 지정된 경우
  if (targetAccountId) {
    const accountRef = db.collection('Companies').doc(userCompanyCode).collection('BankAccounts').doc(targetAccountId);
    const initialAccSnap = await accountRef.get();
    if (!initialAccSnap.exists) throw new Error(`존재하지 않는 계좌입니다: ${targetAccountId}`);
    const actualAccountNumber = String(initialAccSnap.data()?.accountNumber || targetAccountId);

    const parsedItems: Array<{
      item: ReturnType<typeof normalizeBankRow> extends { row?: infer R } ? NonNullable<R> : never;
      ref: FirebaseFirestore.DocumentReference;
      data: Record<string, unknown>;
      delta: number;
    }> = [];

    for (let i = 0; i < jsonRows.length; i++) {
      const rowNumber = i + headerRow + 1;
      const res = normalizeBankRow(actualAccountNumber, jsonRows[i], rowNumber, fingerprintMap);
      if (!res.valid) {
        if (failedRows.length < 50) failedRows.push({ rowNumber, rowIndex: rowNumber, reason: res.reason || '오류 행' });
        if (res.isInvalidDate) invalidDateCount++;
        continue;
      }
      const item = res.row!;
      if (item.seq > 1) duplicateOccurrenceCount++;
      parsedItems.push({
        item,
        ref: db.collection('Companies').doc(userCompanyCode).collection('BankTransactions').doc(item.id) as unknown as FirebaseFirestore.DocumentReference,
        data: {
          id: item.id, provider, accountId: targetAccountId, accountNumber: actualAccountNumber,
          date: item.date, date_ymd: item.date_ymd, summary: item.summary, amount: item.amount,
          type: item.type, fileObjectKey: objectKey, created_at: timestamp,
        },
        delta: item.type === 'DEPOSIT' ? item.amount : -item.amount,
      });
    }

    if (parsedItems.length === 0) {
      throw new Error(`PARSE_EMPTY: [${fileName}] 파싱 가능한 은행 거래 데이터가 없습니다. 파일 형식을 확인해주세요.`);
    }

    const CHUNK_SIZE = 400;
    const committedHashes = new Set<string>();
    let totalNewCount = 0;
    let totalSkippedCount = 0;

    for (let i = 0; i < parsedItems.length; i += CHUNK_SIZE) {
      const chunk = parsedItems.slice(i, i + CHUNK_SIZE);
      const txRefs = chunk.map((item) => item.ref);

      const chunkResult = await db.runTransaction(async (transaction: FirebaseFirestore.Transaction) => {
        const refsToRead = updateBalance ? [...txRefs, accountRef as unknown as FirebaseFirestore.DocumentReference] : txRefs;
        const snapshots = await transaction.getAll(...refsToRead);
        let chunkDelta = 0, chunkNewCount = 0, chunkSkippedCount = 0;
        const newItemsToWrite: Array<{ ref: FirebaseFirestore.DocumentReference; data: Record<string, unknown> }> = [];
        const newlySeenInChunk = new Set<string>();

        for (let j = 0; j < chunk.length; j++) {
          const snap = snapshots[j], item = chunk[j];
          if (snap.exists || committedHashes.has(item.item.id) || newlySeenInChunk.has(item.item.id)) {
            chunkSkippedCount++;
            continue;
          }
          newlySeenInChunk.add(item.item.id);
          chunkDelta += item.delta;
          chunkNewCount++;
          newItemsToWrite.push(item);
        }

        for (const item of newItemsToWrite) transaction.set(item.ref, item.data, { merge: true });
        if (updateBalance && chunkNewCount > 0) {
          const accSnap = snapshots[snapshots.length - 1];
          if (accSnap && accSnap.exists) {
            const currentBalance = Number(accSnap.data()?.balance) || 0;
            transaction.update(accountRef as unknown as FirebaseFirestore.DocumentReference, {
              balance: currentBalance + chunkDelta, last_synced_at: timestamp, updated_at: timestamp,
            });
          }
        }
        return { chunkNewCount, chunkSkippedCount, newHashes: Array.from(newlySeenInChunk) };
      });

      totalNewCount += chunkResult.chunkNewCount;
      totalSkippedCount += chunkResult.chunkSkippedCount;
      for (const h of chunkResult.newHashes) committedHashes.add(h);
    }

    return {
      newCount: totalNewCount, skippedCount: totalSkippedCount, invalidDateCount,
      duplicateOccurrenceCount, failedRows, newTransactions: totalNewCount, skippedTransactions: totalSkippedCount,
    };
  }

  // 2. account_id가 없는 경우 (UNASSIGNED)
  let parsedCount = 0, batch = db.batch(), opCount = 0, committedCount = 0, committedBatches = 0;

  for (let i = 0; i < jsonRows.length; i++) {
    const rowNumber = i + headerRow + 1;
    const res = normalizeBankRow('UNASSIGNED', jsonRows[i], rowNumber, fingerprintMap);
    if (!res.valid) {
      if (failedRows.length < 50) failedRows.push({ rowNumber, rowIndex: rowNumber, reason: res.reason || '오류 행' });
      if (res.isInvalidDate) invalidDateCount++;
      continue;
    }
    const item = res.row!;
    if (item.seq > 1) duplicateOccurrenceCount++;
    batch.set(db.collection('Companies').doc(userCompanyCode).collection('BankTransactions').doc(item.id), {
      id: item.id, provider, accountNumber: 'UNASSIGNED', date: item.date, date_ymd: item.date_ymd,
      summary: item.summary, amount: item.amount, type: item.type, fileObjectKey: objectKey, created_at: timestamp,
    }, { merge: true });
    opCount++;
    parsedCount++;

    if (opCount % BATCH_CHUNK_SIZE === 0) {
      try {
        await batch.commit();
        committedBatches++; committedCount = opCount; batch = db.batch();
      } catch (commitErr: any) {
        throw new FallbackProcessingError(
          `청크 #${committedBatches + 1} 커밋 실패: ${commitErr.message || commitErr} (${committedBatches}개 청크, ${committedCount}건 커밋 후 실패, 부분 반영됨)`,
          committedCount, committedBatches, parsedCount
        );
      }
    }
  }

  if (opCount % BATCH_CHUNK_SIZE !== 0) {
    try {
      await batch.commit();
      committedBatches++; committedCount = opCount;
    } catch (commitErr: any) {
      throw new FallbackProcessingError(
        `마지막 청크 #${committedBatches + 1} 커밋 실패: ${commitErr.message || commitErr} (${committedBatches}개 청크, ${committedCount}건 커밋 후 실패, 부분 반영됨)`,
        committedCount, committedBatches, parsedCount
      );
    }
  }

  if (parsedCount === 0) throw new Error(`PARSE_EMPTY: [${fileName}] 파싱 가능한 은행 거래 데이터가 없습니다. 파일 형식을 확인해주세요.`);

  return {
    newCount: parsedCount, skippedCount: 0, invalidDateCount, duplicateOccurrenceCount,
    failedRows, newTransactions: parsedCount, skippedTransactions: 0,
  };
}
