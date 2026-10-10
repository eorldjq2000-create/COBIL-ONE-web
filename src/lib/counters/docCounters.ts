import { getAdminDb } from '@/lib/firebase-admin';
import { Transaction } from 'firebase-admin/firestore';

export interface GenerateDocNumberOptions {
  company_code: string;
  prefix: string; // 예: 'SO', 'PO', 'NCR', 'CAPA', 'EST', 'ASN'
  date?: Date;
  padding?: number; // 기본 5자리 (예: 00001)
  transaction?: Transaction; // 외부 트랜잭션이 있을 경우 주입
}

export interface DocCounterRead {
  ref: FirebaseFirestore.DocumentReference;
  prefix: string;
  yearMonth: string;
  nextSeq: number;
  padding: number;
  written: boolean;
}

function assertCounterOptions(o: { company_code?: string; prefix?: string }): void {
  if (!o.company_code || !o.prefix) {
    throw new Error('company_code and prefix are required for doc numbering.');
  }
}

function counterTarget(options: { company_code: string; prefix: string; date?: Date }) {
  const { company_code, prefix, date = new Date() } = options;
  const kstDate = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  const year = kstDate.getUTCFullYear();
  const month = String(kstDate.getUTCMonth() + 1).padStart(2, '0');
  const yearMonth = `${year}${month}`;

  const prefixUpper = prefix.toUpperCase();
  const counterDocId = `${prefixUpper}_${yearMonth}`;
  const adminDb = getAdminDb();
  const counterRef = adminDb
    .collection('Companies')
    .doc(company_code)
    .collection('DocCounters')
    .doc(counterDocId);

  return { prefix: prefixUpper, yearMonth, counterRef };
}

// ponytail: 한 트랜잭션에서 같은 접두어 2개는 같은 번호가 나온다 — 필요해지면 count 인자 추가
export async function readDocCounter(
  tx: Transaction,
  options: Omit<GenerateDocNumberOptions, 'transaction'>
): Promise<DocCounterRead> {
  assertCounterOptions(options);
  const { prefix, yearMonth, counterRef } = counterTarget(options);
  const snap = await tx.get(counterRef);
  const nextSeq = snap.exists ? Number(snap.data()?.current_seq || 0) + 1 : 1;

  return {
    ref: counterRef,
    prefix,
    yearMonth,
    nextSeq,
    padding: options.padding ?? 5,
    written: false,
  };
}

export function writeDocCounter(tx: Transaction, read: DocCounterRead): string {
  if (read.written) {
    throw new Error('DOC_COUNTER_ALREADY_WRITTEN');
  }

  tx.set(
    read.ref,
    {
      prefix: read.prefix,
      year_month: read.yearMonth,
      current_seq: read.nextSeq,
      updated_at: new Date().toISOString(),
    },
    { merge: true }
  );

  read.written = true;
  return `${read.prefix}-${read.yearMonth}-${String(read.nextSeq).padStart(read.padding, '0')}`;
}

/**
 * 기업 및 도메인별 원자적 문서 일련번호 채번 엔진
 * 포맷: {PREFIX}-{YYYYMM}-{00001} (월별 순번 리셋)
 */
export async function generateDocNumber(options: GenerateDocNumberOptions): Promise<string> {
  assertCounterOptions(options);

  const { transaction: externalTx, ...rest } = options;
  const run = async (tx: Transaction) => writeDocCounter(tx, await readDocCounter(tx, rest));

  if (externalTx) {
    return await run(externalTx);
  } else {
    return await getAdminDb().runTransaction(run);
  }
}
