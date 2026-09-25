import { db } from '@/lib/firebaseAdmin';
import { parseCardExcelRow } from '@/lib/excelParser';
import ExcelJS from 'exceljs';
import { worksheetToJson } from '@/lib/excel/exceljsRead';
import { MAX_ROWS, MAX_SHEETS, BATCH_CHUNK_SIZE, FallbackProcessingError } from '../types';

export async function processCardFallback({
  userCompanyCode,
  buffer,
  objectKey,
  hash: _hash,
  timestamp,
  fileName,
  uid,
}: {
  userCompanyCode: string;
  buffer: Buffer;
  objectKey: string;
  hash: string;
  timestamp: string;
  fileName: string;
  uid: string;
}) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as Parameters<typeof workbook.xlsx.load>[0]);
  if (workbook.worksheets.length > MAX_SHEETS) {
    throw new Error(`과도한 시트 개수입니다 (최대 ${MAX_SHEETS}개 허용).`);
  }
  const worksheet = workbook.worksheets[0];
  if (!worksheet) {
    throw new Error(`PARSE_EMPTY: [${fileName}] 파일에 시트가 존재하지 않습니다.`);
  }
  const jsonRows: Record<string, unknown>[] = worksheetToJson(worksheet);

  if (jsonRows.length > MAX_ROWS) {
    throw new Error(`처리 가능한 최대 행 수를 초과했습니다 (최대 ${MAX_ROWS}행 허용).`);
  }

  let parsedCount = 0;
  let skippedCount = 0;
  let batch = db.batch();
  let opCount = 0;
  let committedCount = 0;
  let committedBatches = 0;

  for (const row of jsonRows) {
    const parsed = parseCardExcelRow(row);
    if (parsed) {
      // CODEF로 이미 등록된 거래(legacy_hash == 이 행의 hash) 확인
      const txCol = db
        .collection('Companies')
        .doc(userCompanyCode)
        .collection('CardTransactions');

      if (typeof txCol?.where === 'function') {
        const existingSnap = await txCol
          .where('legacy_hash', '==', parsed.hash)
          .limit(1)
          .get();

        if (!existingSnap?.empty) {
          skippedCount++;
          continue;
        }
      }

      const cardDocRef = db.collection('Companies').doc(userCompanyCode).collection('CardTransactions').doc(parsed.hash);
      batch.set(cardDocRef, {
        card_no: parsed.card_no,
        approved_at: parsed.approved_at,
        merchant_name: parsed.merchant_name,
        amount: parsed.amount,
        supply_value: parsed.supply_value,
        tax_value: parsed.tax_value,
        deductibleStatus: parsed.deductibleStatus,
        categoryRecommendation: parsed.categoryRecommendation,
        entryType: parsed.entryType,
        isScrapped: parsed.isScrapped,
        fileObjectKey: objectKey,
        created_at: timestamp,
        uid,
      }, { merge: true });
      opCount++;
      parsedCount++;

      if (opCount % BATCH_CHUNK_SIZE === 0) {
        try {
          await batch.commit();
          committedBatches++;
          committedCount = opCount;
          batch = db.batch();
        } catch (commitErr: any) {
          throw new FallbackProcessingError(
            `청크 #${committedBatches + 1} 커밋 실패: ${commitErr.message || commitErr} (${committedBatches}개 청크, ${committedCount}건 커밋 후 실패, 부분 반영됨)`,
            committedCount,
            committedBatches,
            parsedCount
          );
        }
      }
    }
  }

  if (opCount > 0 && opCount % BATCH_CHUNK_SIZE !== 0) {
    try {
      await batch.commit();
      committedBatches++;
      committedCount = opCount;
    } catch (commitErr: any) {
      throw new FallbackProcessingError(
        `마지막 청크 #${committedBatches + 1} 커밋 실패: ${commitErr.message || commitErr} (${committedBatches}개 청크, ${committedCount}건 커밋 후 실패, 부분 반영됨)`,
        committedCount,
        committedBatches,
        parsedCount
      );
    }
  }

  if (parsedCount === 0 && skippedCount === 0) {
    throw new Error(`PARSE_EMPTY: [${fileName}] 파싱 가능한 카드 거래 데이터가 없습니다. 파일 형식을 확인해주세요.`);
  }

  return {
    parsedCount,
    committedCount,
    skippedCount,
  };
}
