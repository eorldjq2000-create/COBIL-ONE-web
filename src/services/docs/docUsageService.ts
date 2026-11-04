import { FieldValue } from 'firebase-admin/firestore';
import { DOC_QUOTA_BYTES } from '@/lib/docs/docConstants';
import { DocUsageSummary } from '@/lib/docs/docTypes';

export async function getDocUsage(db: any, cc: string): Promise<DocUsageSummary> {
  const ref = db.collection('Companies').doc(cc).collection('DocUsage').doc('summary');
  const snap = await ref.get();
  const data = snap.exists ? snap.data() : {};
  const bytes_total = typeof data?.bytes_total === 'number' ? data.bytes_total : 0;
  const doc_count = typeof data?.doc_count === 'number' ? data.doc_count : 0;
  return {
    bytes_total,
    doc_count,
    max_bytes: DOC_QUOTA_BYTES,
  };
}

export async function checkQuotaAvailable(
  db: any,
  cc: string,
  additionalBytes: number
): Promise<{ allowed: boolean; currentBytes: number; maxBytes: number }> {
  const usage = await getDocUsage(db, cc);
  const projected = usage.bytes_total + additionalBytes;
  return {
    allowed: projected <= usage.max_bytes,
    currentBytes: usage.bytes_total,
    maxBytes: usage.max_bytes,
  };
}

export function updateDocUsageTx(
  tx: any,
  db: any,
  cc: string,
  deltaBytes: number,
  deltaCount: number
): void {
  const ref = db.collection('Companies').doc(cc).collection('DocUsage').doc('summary');
  tx.set(
    ref,
    {
      bytes_total: FieldValue.increment(deltaBytes),
      doc_count: FieldValue.increment(deltaCount),
      updated_at: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );
}
