import { db } from '@/lib/firebaseAdmin';
import { parseTaxInvoiceExcelRow } from '@/lib/excelParser';
import ExcelJS from 'exceljs';
import { worksheetToJson } from '@/lib/excel/exceljsRead';
import { toKstDateString } from '@/lib/kst';
import { normalizeUsageDate } from '@/lib/finance/usageDate';
import { getPostingMode, resolveEntryStatus } from '@/lib/finance/postingMode';
import { JournalEntrySchema, assertBalanced } from '@/validators/journalEntry.schema';
import { MAX_ROWS, MAX_SHEETS, BATCH_CHUNK_SIZE, FallbackProcessingError } from '../types';

export async function processVatFallback({
  userCompanyCode, buffer, objectKey, hash: _hash, timestamp, fileName, uid,
}: {
  userCompanyCode: string; buffer: Buffer; objectKey: string; hash: string; timestamp: string; fileName: string; uid: string;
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

  const parsedRows: Array<NonNullable<ReturnType<typeof parseTaxInvoiceExcelRow>>> = [];
  for (const row of jsonRows) {
    const parsed = parseTaxInvoiceExcelRow(row);
    if (parsed) {
      parsedRows.push(parsed);
    }
  }

  if (parsedRows.length === 0) {
    throw new Error(`PARSE_EMPTY: [${fileName}] 파싱 가능한 세금계산서 데이터가 없습니다. 파일 형식을 확인해주세요.`);
  }

  const postingMode = await getPostingMode(db, userCompanyCode);
  const entryStatus = resolveEntryStatus(postingMode, 'AUTO');

  let journalSkippedCount = 0;
  interface PreparedRow {
    parsed: NonNullable<ReturnType<typeof parseTaxInvoiceExcelRow>>;
    journalData?: any;
    journalDocId?: string;
  }

  const preparedRows: PreparedRow[] = [];
  const journalRefMap = new Map<string, any>();

  for (const parsed of parsedRows) {
    let journalData: any;
    let journalDocId: string | undefined;

    if (parsed.type === '매입' && parsed.type_explicit === true && parsed.tax_amount > 0) {
      const normDate = parsed.date ? normalizeUsageDate(parsed.date) : toKstDateString();
      const roundedTax = Math.round(parsed.tax_amount);
      const candidateId = `PVAT_${parsed.hash}`;
      const candidateData = {
        type: 'MANUAL' as const,
        date: normDate ?? '',
        total_amount: roundedTax,
        description: `[매입 부가세] ${parsed.client}`,
        source: 'PURCHASE_VAT',
        source_doc_id: parsed.hash,
        status: entryStatus,
        lines: [
          { account_code: '135', account_name: '부가세대급금', debit: roundedTax, credit: 0, memo: `[매입 부가세] ${parsed.client}` },
          { account_code: '251', account_name: '외상매입금', debit: 0, credit: roundedTax, memo: `[매입 부가세] ${parsed.client}` },
        ],
        created_at: timestamp,
        created_by: uid,
      };

      const parseResult = JournalEntrySchema.safeParse(candidateData);
      let isValid = false;
      if (parseResult.success) {
        try {
          assertBalanced(parseResult.data);
          isValid = true;
        } catch {
          isValid = false;
        }
      }

      if (isValid) {
        journalData = candidateData;
        journalDocId = candidateId;
        if (!journalRefMap.has(journalDocId)) {
          journalRefMap.set(
            journalDocId,
            db.collection('Companies').doc(userCompanyCode).collection('JournalEntries').doc(journalDocId)
          );
        }
      } else {
        journalSkippedCount++;
      }
    }

    preparedRows.push({ parsed, journalData, journalDocId });
  }

  const existingJournalIds = new Set<string>();
  const journalRefs = Array.from(journalRefMap.values());
  for (let i = 0; i < journalRefs.length; i += 100) {
    const chunk = journalRefs.slice(i, i + 100);
    const snapshots = await db.getAll(...chunk);
    for (const snap of snapshots) {
      if (snap.exists) existingJournalIds.add(snap.id);
    }
  }

  let parsedCount = 0;
  let batch = db.batch();
  let opCount = 0;
  let committedCount = 0;
  let committedBatches = 0;

  for (const { parsed, journalData, journalDocId } of preparedRows) {
    const vatDocRef = db.collection('Companies').doc(userCompanyCode).collection('TaxInvoices').doc(parsed.hash);
    const taxInvoiceDoc: Record<string, any> = {
      type: parsed.type, client: parsed.client, supply_amount: parsed.supply_amount,
      tax_amount: parsed.tax_amount, date: parsed.date, app_no: parsed.app_no,
      status: 'SUCCESS', fileObjectKey: objectKey, created_at: timestamp, created_by: uid,
    };

    if (journalDocId && journalData) {
      taxInvoiceDoc.journal_id = journalDocId;
      if (!existingJournalIds.has(journalDocId)) {
        existingJournalIds.add(journalDocId);
        const journalRef = db.collection('Companies').doc(userCompanyCode).collection('JournalEntries').doc(journalDocId);
        batch.set(journalRef, journalData);
        opCount++;
      }
    }

    batch.set(vatDocRef, taxInvoiceDoc, { merge: true });
    opCount++;
    parsedCount++;

    if (opCount - committedCount >= BATCH_CHUNK_SIZE) {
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

  if (opCount > committedCount) {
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

  if (parsedCount === 0) {
    throw new Error(`PARSE_EMPTY: [${fileName}] 파싱 가능한 세금계산서 데이터가 없습니다. 파일 형식을 확인해주세요.`);
  }

  return { success: true, parsedCount, journal_skipped: journalSkippedCount };
}
