import { lettersOfCreditCol, tradeDocsCol } from '@/lib/trade/tradeDocModel';
import { filterByScope } from '@/lib/branch/serverScope';
import { LcInputDoc } from '@/lib/trade/pickLcInputs';

export async function readLcContext(
  get: (x: any) => Promise<any>,
  db: any,
  cc: string,
  lcId: string,
  scope: 'ALL' | string[]
): Promise<{ lc: Record<string, any> | null; candidates: LcInputDoc[] }> {
  const lcRef = lettersOfCreditCol(db, cc).doc(lcId);
  const lcSnap = await get(lcRef);

  let lc: Record<string, any> | null = null;
  if (lcSnap && lcSnap.exists) {
    const data = lcSnap.data();
    if (scope === 'ALL' || filterByScope([data], scope).length > 0) {
      lc = { id: lcSnap.id, ...data };
    }
  }

  const q = tradeDocsCol(db, cc)
    .where('lc_id', '==', lcId)
    .where('status', '==', 'CONFIRMED');
  // ponytail: 신용장 1건에 확정 서류가 수십 건을 넘으면 limit+정렬 인덱스
  const qSnap = await get(q);
  const rawDocs = qSnap?.docs ?? [];
  const visibleDocs =
    scope === 'ALL'
      ? rawDocs
      : rawDocs.filter(
          (docSnap: any) => filterByScope([docSnap.data()], scope).length > 0
        );

  const candidates: LcInputDoc[] = visibleDocs.map((docSnap: any) => {
    const d = docSnap.data();
    const fields =
      d.fields && typeof d.fields === 'object' && !Array.isArray(d.fields)
        ? d.fields
        : {};
    const confirmedAt =
      typeof d.confirmed_at === 'number' ? d.confirmed_at : null;
    return {
      id: docSnap.id,
      rev: typeof d.rev === 'number' ? d.rev : 1,
      doc_type: d.doc_type,
      fields,
      confirmed_at: confirmedAt,
    };
  });

  return { lc, candidates };
}
