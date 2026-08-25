import { getAdminDb } from '@/lib/firebase-admin';
import { Transaction } from 'firebase-admin/firestore';

export interface GenerateDocNumberOptions {
  company_code: string;
  prefix: string; // 예: 'SO', 'PO', 'NCR', 'CAPA', 'EST', 'ASN'
  date?: Date;
  padding?: number; // 기본 5자리 (예: 00001)
  transaction?: Transaction; // 외부 트랜잭션이 있을 경우 주입
}

/**
 * 기업 및 도메인별 원자적 문서 일련번호 채번 엔진
 * 포맷: {PREFIX}-{YYYYMM}-{00001} (월별 순번 리셋)
 */
export async function generateDocNumber(options: GenerateDocNumberOptions): Promise<string> {
  const {
    company_code,
    prefix,
    date = new Date(),
    padding = 5,
    transaction: externalTx,
  } = options;

  if (!company_code || !prefix) {
    throw new Error('company_code and prefix are required for doc numbering.');
  }

  // KST 기준 연월 계산 (YYYYMM)
  const kstDate = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  const year = kstDate.getUTCFullYear();
  const month = String(kstDate.getUTCMonth() + 1).padStart(2, '0');
  const yearMonth = `${year}${month}`;

  const counterDocId = `${prefix.toUpperCase()}_${yearMonth}`;
  const adminDb = getAdminDb();
  const counterRef = adminDb
    .collection('Companies')
    .doc(company_code)
    .collection('DocCounters')
    .doc(counterDocId);

  const executeInTx = async (tx: Transaction): Promise<string> => {
    const snap = await tx.get(counterRef);
    let nextSeq = 1;

    if (snap.exists) {
      const currentSeq = Number(snap.data()?.current_seq || 0);
      nextSeq = currentSeq + 1;
    }

    tx.set(
      counterRef,
      {
        prefix: prefix.toUpperCase(),
        year_month: yearMonth,
        current_seq: nextSeq,
        updated_at: new Date().toISOString(),
      },
      { merge: true }
    );

    const seqStr = String(nextSeq).padStart(padding, '0');
    return `${prefix.toUpperCase()}-${yearMonth}-${seqStr}`;
  };

  if (externalTx) {
    return await executeInTx(externalTx);
  } else {
    return await adminDb.runTransaction(executeInTx);
  }
}
