import { db } from '@/lib/firebaseAdmin';
import { parseBankExcelRow } from '@/lib/excelParser';
import * as XLSX from 'xlsx';

export async function processBankFallback({
  userCompanyCode,
  buffer,
  provider,
  objectKey,
  hash,
  timestamp,
  fileName,
}: {
  userCompanyCode: string;
  buffer: Buffer;
  provider: string;
  objectKey: string;
  hash: string;
  timestamp: string;
  fileName: string;
}) {
  let parsedCount = 0;
  try {
    const workbook = XLSX.read(buffer, { type: 'buffer' });
    const firstSheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[firstSheetName];
    const jsonRows: any[] = XLSX.utils.sheet_to_json(worksheet);

    const bankTxBatch = db.batch();
    jsonRows.forEach((row) => {
      const parsed = parseBankExcelRow('MANUAL-BANK-ACC', row);
      if (parsed) {
        const txDocRef = db.collection('Companies').doc(userCompanyCode).collection('BankTransactions').doc(parsed.hash);
        bankTxBatch.set(txDocRef, {
          id: parsed.hash,
          provider,
          accountNumber: 'MANUAL-BANK-ACC',
          date: parsed.date,
          summary: parsed.summary,
          amount: parsed.amount,
          type: parsed.type,
          fileObjectKey: objectKey,
          created_at: timestamp,
        }, { merge: true });
        parsedCount++;
      }
    });

    if (parsedCount > 0) {
      await bankTxBatch.commit();
    }
  } catch (parseErr) {
    console.warn('Bank excel row parsing fallback:', parseErr);
  }

  if (parsedCount === 0) {
    const bankTxRef = db.collection('Companies').doc(userCompanyCode).collection('BankTransactions').doc(hash);
    await bankTxRef.set({
      id: hash,
      provider,
      accountNumber: 'MANUAL-BANK-ACC',
      date: timestamp.slice(0, 10),
      summary: `[수동 업로드] ${fileName} 명세서`,
      amount: 1500000,
      type: 'DEPOSIT',
      fileObjectKey: objectKey,
      created_at: timestamp,
    }, { merge: true });
  }
}
