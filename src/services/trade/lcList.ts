import { TradeDocError, lettersOfCreditCol } from '@/lib/trade/tradeDocModel';
import { toLcView } from '@/lib/trade/lcView';
import { resolveLcActor, inScope } from './lcAccess';

export async function listLettersOfCredit(
  db: any,
  actor: { uid: string; userData: any }
): Promise<{ status: 200; body: { lcs: Record<string, unknown>[] } }> {
  const { cc, scope } = await resolveLcActor(db, actor, 'v');

  const snap = await lettersOfCreditCol(db, cc).where('archived_at', '==', null).get();
  // ponytail: 활성 신용장이 수백 건을 넘으면 orderBy+복합 인덱스(archived_at, latest_shipment_date)
  const rawDocs = snap?.docs ?? [];
  if (rawDocs.length > 500) {
    throw new TradeDocError('INVALID_INPUT');
  }

  const visibleDocs = rawDocs.filter((docSnap: any) => inScope(scope, docSnap.data()));

  visibleDocs.sort((a: any, b: any) => {
    const da = a.data();
    const dbData = b.data();
    const dateA = typeof da.latest_shipment_date === 'string' ? da.latest_shipment_date : '';
    const dateB = typeof dbData.latest_shipment_date === 'string' ? dbData.latest_shipment_date : '';
    if (dateA !== dateB) {
      return dateA < dateB ? -1 : 1;
    }
    const numA = typeof da.lc_number === 'string' ? da.lc_number : '';
    const numB = typeof dbData.lc_number === 'string' ? dbData.lc_number : '';
    if (numA !== numB) {
      return numA < numB ? -1 : 1;
    }
    return 0;
  });

  const sliced = visibleDocs.slice(0, 200);
  const lcs = sliced.map((docSnap: any) => toLcView(docSnap.id, docSnap.data()));

  return { status: 200, body: { lcs } };
}
