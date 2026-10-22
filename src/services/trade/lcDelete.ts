import { TradeDocError, lettersOfCreditCol, tradeDocsCol } from '@/lib/trade/tradeDocModel';
import { resolveLcActor, parseLcId, inScope } from './lcAccess';

export async function deleteLetterOfCredit(
  db: any,
  actor: { uid: string; userData: any },
  lcIdRaw: unknown,
  deps: { nowMs?: number } = {}
): Promise<{ status: 200; body: { id: string; archived?: true; deleted?: true } }> {
  const { cc, scope } = await resolveLcActor(db, actor, 'sw');
  const lcId = parseLcId(lcIdRaw);
  const nowMs = deps.nowMs ?? Date.now();

  const lcRef = lettersOfCreditCol(db, cc).doc(lcId);
  const refQuery = tradeDocsCol(db, cc).where('lc_id', '==', lcId);

  const result = await db.runTransaction(async (t: any) => {
    const [lcSnap, refSnap] = await Promise.all([t.get(lcRef), t.get(refQuery)]);

    if (!lcSnap || !lcSnap.exists) {
      throw new TradeDocError('LC_NOT_FOUND');
    }
    const cur = lcSnap.data();
    if (!inScope(scope, cur)) {
      throw new TradeDocError('LC_NOT_FOUND');
    }

    if (cur.archived_at !== null) {
      return { id: lcId, archived: true as const };
    }

    const refDocs = refSnap?.docs ?? [];
    const hasActiveRef = refDocs.some((d: any) => {
      const status = d.data()?.status;
      return status !== 'VOID' && status !== 'DELETING';
    });

    if (hasActiveRef) {
      t.update(lcRef, {
        archived_at: nowMs,
        updated_at: nowMs,
        updated_by: actor.uid,
        rev: (typeof cur.rev === 'number' ? cur.rev : 1) + 1,
      });
      return { id: lcId, archived: true as const };
    }

    t.delete(lcRef);
    return { id: lcId, deleted: true as const };
  });

  return { status: 200, body: result };
}
