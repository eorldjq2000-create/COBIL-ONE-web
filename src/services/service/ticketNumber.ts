import { toKstDateString } from '@/lib/kst';

export async function generateTicketNumber(
  db: any,
  company_code: string,
  now = new Date()
): Promise<string> {
  const ymd = toKstDateString(now).replace(/-/g, '');
  const counterRef = db
    .collection('Companies')
    .doc(company_code)
    .collection('Counters')
    .doc(`service_ticket_${ymd}`);

  if (typeof db.runTransaction === 'function') {
    const nextSeq = await db.runTransaction(async (tx: any) => {
      const snap = await tx.get(counterRef);
      const current = snap.exists ? Number(snap.data()?.seq) || 0 : 0;
      const next = current + 1;
      tx.set(counterRef, { seq: next, ymd, updated_at: now.toISOString() }, { merge: true });
      return next;
    });
    return `AS-${ymd}-${String(nextSeq).padStart(4, '0')}`;
  }

  // 트랜잭션 미지원 환경 fallback
  const randomSuffix = Math.floor(1000 + Math.random() * 9000);
  return `AS-${ymd}-${randomSuffix}`;
}
