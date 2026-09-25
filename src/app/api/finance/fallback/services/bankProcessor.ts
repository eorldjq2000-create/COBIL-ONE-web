import { db } from '@/lib/firebaseAdmin';
import { parseBankExcelRow } from '@/lib/excelParser';
import ExcelJS from 'exceljs';
import { worksheetToJson } from '@/lib/excel/exceljsRead';
import { MAX_ROWS, MAX_SHEETS, BATCH_CHUNK_SIZE, FallbackProcessingError } from '../types';

export async function processBankFallback({
  userCompanyCode, buffer, provider, objectKey, hash: _hash, timestamp, fileName, account_id, accountId,
}: {
  userCompanyCode: string; buffer: Buffer; provider: string; objectKey: string; hash: string;
  timestamp: string; fileName: string; account_id?: string; accountId?: string;
}) {
  const targetAccountId = (account_id || accountId || '').trim();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as Parameters<typeof workbook.xlsx.load>[0]);
  if (workbook.worksheets.length > MAX_SHEETS) throw new Error(`과도한 시트 개수입니다 (최대 ${MAX_SHEETS}개 허용).`);
  const worksheet = workbook.worksheets[0];
  if (!worksheet) throw new Error(`PARSE_EMPTY: [${fileName}] 파일에 시트가 존재하지 않습니다.`);
  const jsonRows: Record<string, unknown>[] = worksheetToJson(worksheet);
  if (jsonRows.length > MAX_ROWS) throw new Error(`처리 가능한 최대 행 수를 초과했습니다 (최대 ${MAX_ROWS}행 허용).`);

  // 1. account_id가 지정된 경우: 해당 계좌에 연결하고 잔액을 트랜잭션으로 원자적 반영
  if (targetAccountId) {
    const accountRef = db.collection('Companies').doc(userCompanyCode).collection('BankAccounts').doc(targetAccountId);
    const initialAccSnap = await accountRef.get();
    if (!initialAccSnap.exists) throw new Error(`존재하지 않는 계좌입니다: ${targetAccountId}`);
    const actualAccountNumber = String(initialAccSnap.data()?.accountNumber || targetAccountId);

    const parsedItems: Array<{
      parsed: NonNullable<ReturnType<typeof parseBankExcelRow>>;
      ref: FirebaseFirestore.DocumentReference;
      data: Record<string, unknown>;
      delta: number;
    }> = [];

    for (const row of jsonRows) {
      const parsed = parseBankExcelRow(actualAccountNumber, row);
      if (parsed) {
        parsedItems.push({
          parsed,
          ref: db.collection('Companies').doc(userCompanyCode).collection('BankTransactions').doc(parsed.hash) as unknown as FirebaseFirestore.DocumentReference,
          data: {
            id: parsed.hash, provider, accountId: targetAccountId, accountNumber: actualAccountNumber,
            date: parsed.date, summary: parsed.summary, amount: parsed.amount, type: parsed.type,
            fileObjectKey: objectKey, created_at: timestamp,
          },
          delta: parsed.type === 'DEPOSIT' ? parsed.amount : -parsed.amount,
        });
      }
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
        const snapshots = await transaction.getAll(...txRefs, accountRef as unknown as FirebaseFirestore.DocumentReference);
        const accSnap = snapshots[snapshots.length - 1];
        if (!accSnap.exists) throw new Error(`존재하지 않는 계좌입니다: ${targetAccountId}`);

        const currentBalance = Number(accSnap.data()?.balance) || 0;
        let chunkDelta = 0, chunkNewCount = 0, chunkSkippedCount = 0;
        const newItemsToWrite: Array<{ ref: FirebaseFirestore.DocumentReference; data: Record<string, unknown> }> = [];
        const newlySeenInChunk = new Set<string>();

        for (let j = 0; j < chunk.length; j++) {
          const snap = snapshots[j], item = chunk[j];
          if (snap.exists || committedHashes.has(item.parsed.hash) || newlySeenInChunk.has(item.parsed.hash)) {
            chunkSkippedCount++;
            continue;
          }
          newlySeenInChunk.add(item.parsed.hash);
          chunkDelta += item.delta;
          chunkNewCount++;
          newItemsToWrite.push(item);
        }

        for (const item of newItemsToWrite) transaction.set(item.ref, item.data, { merge: true });
        if (chunkNewCount > 0) {
          transaction.update(accountRef as unknown as FirebaseFirestore.DocumentReference, {
            balance: currentBalance + chunkDelta, last_synced_at: timestamp, updated_at: timestamp,
          });
        }
        return { chunkNewCount, chunkSkippedCount, newHashes: Array.from(newlySeenInChunk) };
      });

      totalNewCount += chunkResult.chunkNewCount;
      totalSkippedCount += chunkResult.chunkSkippedCount;
      for (const h of chunkResult.newHashes) committedHashes.add(h);
    }

    return {
      newCount: totalNewCount, skippedCount: totalSkippedCount,
      newTransactions: totalNewCount, skippedTransactions: totalSkippedCount,
    };
  }

  // 2. account_id가 없는 경우: 기존 동작 유지 (계좌 미지정)
  let parsedCount = 0, batch = db.batch(), opCount = 0, committedCount = 0, committedBatches = 0;

  for (const row of jsonRows) {
    const parsed = parseBankExcelRow('UNASSIGNED', row);
    if (parsed) {
      batch.set(db.collection('Companies').doc(userCompanyCode).collection('BankTransactions').doc(parsed.hash), {
        id: parsed.hash, provider, accountNumber: 'UNASSIGNED', date: parsed.date, summary: parsed.summary,
        amount: parsed.amount, type: parsed.type, fileObjectKey: objectKey, created_at: timestamp,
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

  return { newCount: parsedCount, skippedCount: 0, newTransactions: parsedCount, skippedTransactions: 0 };
}
