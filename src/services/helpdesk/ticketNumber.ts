import { toKstDateString } from '@/lib/kst';

export async function generateHelpdeskTicketNumber(
  db: any,
  company_code: string,
  now = new Date(),
  externalTx?: any
): Promise<string> {
  const ymd = toKstDateString(now).replace(/-/g, '');
  const counterRef = db
    .collection('Companies')
    .doc(company_code)
    .collection('Counters')
    .doc('helpdesk_ticket_seq');

  const updateCounter = (snap: any, tx: any) => {
    const current = snap.exists ? Number(snap.data()?.seq) || 0 : 0;
    const next = current + 1;
    tx.set(
      counterRef,
      { seq: next, last_ymd: ymd, updated_at: now.toISOString() },
      { merge: true }
    );
    return next;
  };

  if (externalTx) {
    const snap = await externalTx.get(counterRef);
    const nextSeq = updateCounter(snap, externalTx);
    return `HD-${String(nextSeq).padStart(4, '0')}`;
  }

  if (typeof db.runTransaction === 'function') {
    const nextSeq = await db.runTransaction(async (tx: any) => {
      const snap = await tx.get(counterRef);
      return updateCounter(snap, tx);
    });
    return `HD-${String(nextSeq).padStart(4, '0')}`;
  }

  // fallback
  const randomSuffix = Math.floor(1000 + Math.random() * 9000);
  return `HD-${randomSuffix}`;
}
