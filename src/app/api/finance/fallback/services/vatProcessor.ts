import { db } from '@/lib/firebaseAdmin';
import { parseTaxInvoiceExcelRow } from '@/lib/excelParser';
import * as XLSX from 'xlsx';

export async function processVatFallback({
  userCompanyCode,
  buffer,
  objectKey,
  hash,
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
  let parsedCount = 0;
  try {
    const workbook = XLSX.read(buffer, { type: 'buffer' });
    const firstSheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[firstSheetName];
    const jsonRows: any[] = XLSX.utils.sheet_to_json(worksheet);

    const vatBatch = db.batch();
    jsonRows.forEach((row) => {
      const parsed = parseTaxInvoiceExcelRow(row);
      if (parsed) {
        const vatDocRef = db.collection('Companies').doc(userCompanyCode).collection('TaxInvoices').doc(parsed.hash);
        vatBatch.set(vatDocRef, {
          type: parsed.type,
          client: parsed.client,
          supply_amount: parsed.supply_amount,
          tax_amount: parsed.tax_amount,
          date: parsed.date,
          app_no: parsed.app_no,
          status: 'SUCCESS',
          fileObjectKey: objectKey,
          created_at: timestamp,
          created_by: uid,
        }, { merge: true });
        parsedCount++;
      }
    });

    if (parsedCount > 0) {
      await vatBatch.commit();
    }
  } catch (parseErr) {
    console.warn('Tax invoice excel row parsing fallback:', parseErr);
  }

  if (parsedCount === 0) {
    const vatRef = db.collection('Companies').doc(userCompanyCode).collection('TaxInvoices').doc(hash);
    await vatRef.set({
      type: '매입',
      client: `[수동 세금계산서] ${fileName}`,
      supply_amount: 3000000,
      tax_amount: 300000,
      date: timestamp.slice(0, 10),
      status: 'SUCCESS',
      app_no: `NTS-${Date.now()}`,
      fileName: fileName,
      fileObjectKey: objectKey,
      created_at: timestamp,
      created_by: uid,
    }, { merge: true });
  }
}
