import { db } from '@/lib/firebaseAdmin';
import { parseTaxInvoiceExcelRow } from '@/lib/excelParser';
import ExcelJS from 'exceljs';
import { worksheetToJson } from '@/lib/excel/exceljsRead';
import { toKstDateString } from '@/lib/kst';
import { normalizeUsageDate } from '@/lib/finance/usageDate';
import { getPostingMode, resolveEntryStatus } from '@/lib/finance/postingMode';
import { JournalEntrySchema, assertBalanced } from '@/validators/journalEntry.schema';
import { FieldValue } from 'firebase-admin/firestore';
import { ensureAccount135 } from '@/lib/finance/ensureAccount135';
import { assertMonthOpen, AccountingMonthLockedError } from '@/lib/finance/monthLock';
import { MAX_ROWS, MAX_SHEETS, BATCH_CHUNK_SIZE, FallbackProcessingError } from '../types';
import { resolveActorBranchUid } from '@/lib/branch/docBranch';
import type { PreparedRow } from './vatProcessor.parts';

export async function processVatFallback({
  userCompanyCode, buffer, objectKey, hash: _hash, timestamp, fileName, uid,
}: {
  userCompanyCode: string; buffer: Buffer; objectKey: string; hash: string; timestamp: string; fileName: string; uid: string;
}) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as Parameters<typeof workbook.xlsx.load>[0]);
  if (workbook.worksheets.length > MAX_SHEETS) throw new Error(`과도한 시트 개수입니다 (최대 ${MAX_SHEETS}개 허용).`);
  const worksheet = workbook.worksheets[0];
  if (!worksheet) throw new Error(`PARSE_EMPTY: [${fileName}] 파일에 시트가 존재하지 않습니다.`);
  const jsonRows: Record<string, unknown>[] = worksheetToJson(worksheet);
  if (jsonRows.length > MAX_ROWS) throw new Error(`처리 가능한 최대 행 수를 초과했습니다 (최대 ${MAX_ROWS}행 허용).`);

  const parsedRows = jsonRows.map(parseTaxInvoiceExcelRow).filter((p): p is NonNullable<typeof p> => Boolean(p));
  if (parsedRows.length === 0) throw new Error(`PARSE_EMPTY: [${fileName}] 파싱 가능한 세금계산서 데이터가 없습니다. 파일 형식을 확인해주세요.`);

  const postingMode = await getPostingMode(db, userCompanyCode);
  const entryStatus = resolveEntryStatus(postingMode, 'AUTO');
  const branch_uid = await resolveActorBranchUid(db, userCompanyCode, uid);

  let journalSkippedCount = 0;
  const hashCounts = new Map<string, number>();

  const preparedRows: PreparedRow[] = [];
  const journalRefMap = new Map<string, any>();

  for (const parsed of parsedRows) {
    const count = (hashCounts.get(parsed.hash) || 0) + 1;
    hashCounts.set(parsed.hash, count);
    const invoiceDocId = count === 1 ? parsed.hash : `${parsed.hash}_${count}`;

    let journalData: any;
    let journalDocId: string | undefined;
    let journalSkippedReason: string | undefined;

    const candidateId = count === 1 ? `PVAT_${parsed.hash}` : `PVAT_${parsed.hash}_${count}`;
    if (!journalRefMap.has(candidateId)) {
      journalRefMap.set(candidateId, db.collection('Companies').doc(userCompanyCode).collection('JournalEntries').doc(candidateId));
    }

    if (parsed.type === '매입') {
      const normDate = parsed.date ? normalizeUsageDate(parsed.date) : toKstDateString();
      const roundedTax = Math.round(parsed.tax_amount);
      if (parsed.type_explicit !== true) {
        journalSkippedReason = 'TYPE_NOT_EXPLICIT';
      } else if (!normDate) {
        journalSkippedReason = 'INVALID_DATE';
      } else if (roundedTax <= 0) {
        journalSkippedReason = 'SCHEMA_INVALID';
      } else {
        const candidateData = {
          type: 'MANUAL' as const,
          date: normDate,
          total_amount: roundedTax,
          description: `[매입 부가세] ${parsed.client}`,
          source: 'PURCHASE_VAT',
          source_doc_id: invoiceDocId,
          status: entryStatus,
          lines: [
            { account_code: '135', account_name: '부가세대급금', debit: roundedTax, credit: 0, memo: `[매입 부가세] ${parsed.client}` },
            { account_code: '251', account_name: '외상매입금', debit: 0, credit: roundedTax, memo: `[매입 부가세] ${parsed.client}` },
          ],
          created_at: timestamp,
          created_by: uid,
          branch_uid,
        };

        const parseResult = JournalEntrySchema.safeParse(candidateData);
        let isValid = false;
        if (parseResult.success) {
          try { assertBalanced(parseResult.data); isValid = true; } catch { isValid = false; }
        }

        if (isValid) {
          journalData = candidateData;
          journalDocId = candidateId;
        } else {
          journalSkippedReason = 'SCHEMA_INVALID';
        }
      }
    }

    preparedRows.push({ parsed, journalData, journalDocId, invoiceDocId, journalSkippedReason });
  }

  if (preparedRows.some(r => r.journalDocId && r.journalData)) {
    await ensureAccount135(db, userCompanyCode);
  }

  const existingJournalIds = new Set<string>();
  const journalRefs = Array.from(journalRefMap.values());
  for (let i = 0; i < journalRefs.length; i += 100) {
    const snapshots = await db.getAll(...journalRefs.slice(i, i + 100));
    for (const snap of snapshots) if (snap.exists) existingJournalIds.add(snap.id);
  }

  let parsedCount = 0;
  let batch = db.batch();
  let opCount = 0, committedCount = 0, committedBatches = 0;

  for (const { parsed, journalData, journalDocId, invoiceDocId, journalSkippedReason } of preparedRows) {
    const vatDocRef = db.collection('Companies').doc(userCompanyCode).collection('TaxInvoices').doc(invoiceDocId);
    const taxInvoiceDoc: Record<string, any> = {
      type: parsed.type, client: parsed.client, supply_amount: parsed.supply_amount,
      tax_amount: parsed.tax_amount, date: parsed.date, app_no: parsed.app_no,
      status: 'SUCCESS', fileObjectKey: objectKey, created_at: timestamp, created_by: uid,
      branch_uid,
    };

    const pvatId = journalDocId || (invoiceDocId.includes('_') ? `PVAT_${invoiceDocId}` : `PVAT_${invoiceDocId}`);
    const pvatExists = existingJournalIds.has(pvatId);

    if (journalDocId && journalData) {
      if (!pvatExists) {
        let isLocked = false;
        try {
          await assertMonthOpen(db, userCompanyCode, journalData.date);
        } catch (err) {
          if (err instanceof AccountingMonthLockedError) isLocked = true;
          else throw err;
        }
        if (isLocked) {
          taxInvoiceDoc.journal_skipped_reason = 'ACCOUNTING_MONTH_LOCKED';
          taxInvoiceDoc.journal_id = FieldValue.delete();
          journalSkippedCount++;
        } else {
          taxInvoiceDoc.journal_id = journalDocId;
          taxInvoiceDoc.journal_skipped_reason = FieldValue.delete();
          existingJournalIds.add(journalDocId);
          batch.set(db.collection('Companies').doc(userCompanyCode).collection('JournalEntries').doc(journalDocId), journalData);
          opCount++;
        }
      } else {
        taxInvoiceDoc.journal_id = journalDocId;
        taxInvoiceDoc.journal_skipped_reason = FieldValue.delete();
      }
    } else if (pvatExists) {
      taxInvoiceDoc.journal_id = pvatId;
      taxInvoiceDoc.journal_skipped_reason = FieldValue.delete();
    } else if (journalSkippedReason) {
      taxInvoiceDoc.journal_skipped_reason = journalSkippedReason;
      taxInvoiceDoc.journal_id = FieldValue.delete();
      journalSkippedCount++;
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
          committedCount, committedBatches, parsedCount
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
        committedCount, committedBatches, parsedCount
      );
    }
  }

  if (parsedCount === 0) throw new Error(`PARSE_EMPTY: [${fileName}] 파싱 가능한 세금계산서 데이터가 없습니다. 파일 형식을 확인해주세요.`);
  return { success: true, parsedCount, journal_skipped: journalSkippedCount };
}
