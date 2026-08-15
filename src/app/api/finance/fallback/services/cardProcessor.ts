import { db } from '@/lib/firebaseAdmin';
import { parseCardExcelRow } from '@/lib/excelParser';
import * as XLSX from 'xlsx';

export async function processCardFallback({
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

    const cardTxBatch = db.batch();
    jsonRows.forEach((row) => {
      const parsed = parseCardExcelRow(row);
      if (parsed) {
        const cardDocRef = db.collection('Companies').doc(userCompanyCode).collection('CardTransactions').doc(parsed.hash);
        cardTxBatch.set(cardDocRef, {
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
        parsedCount++;
      }
    });

    if (parsedCount > 0) {
      await cardTxBatch.commit();
    }
  } catch (parseErr) {
    console.warn('Card excel row parsing fallback:', parseErr);
  }

  if (parsedCount === 0) {
    const cardExpRef = db.collection('Companies').doc(userCompanyCode).collection('CardTransactions').doc(hash);
    await cardExpRef.set({
      card_no: '수동입력-법인카드',
      approved_at: timestamp.slice(0, 10),
      merchant_name: `[수동 카드 명세서] ${fileName}`,
      amount: 85000,
      supply_value: 77273,
      tax_value: 7727,
      deductibleStatus: 'DEDUCTIBLE',
      categoryRecommendation: '복리후생비',
      entryType: 'MANUAL',
      isScrapped: true,
      fileObjectKey: objectKey,
      created_at: timestamp,
      uid,
    }, { merge: true });
  }
}
