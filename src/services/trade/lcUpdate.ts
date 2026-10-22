import { TradeDocError, lettersOfCreditCol } from '@/lib/trade/tradeDocModel';
import { toLcView } from '@/lib/trade/lcView';
import { parseLcPatch, assertLcDates } from '@/lib/trade/lcInput';
import { resolveLcActor, parseLcId, inScope } from './lcAccess';

export async function updateLetterOfCredit(
  db: any,
  actor: { uid: string; userData: any },
  lcIdRaw: unknown,
  rawBody: unknown,
  deps: { nowMs?: number } = {}
): Promise<{ status: 200; body: { lc: Record<string, unknown> } }> {
  const { cc, scope } = await resolveLcActor(db, actor, 'sw');
  const lcId = parseLcId(lcIdRaw);
  const { rev, patch } = parseLcPatch(rawBody);
  const nowMs = deps.nowMs ?? Date.now();

  const lcRef = lettersOfCreditCol(db, cc).doc(lcId);

  const updatedDoc = await db.runTransaction(async (t: any) => {
    const snap = await t.get(lcRef);
    if (!snap || !snap.exists) {
      throw new TradeDocError('LC_NOT_FOUND');
    }
    const cur = snap.data();
    if (!inScope(scope, cur) || cur.archived_at !== null) {
      throw new TradeDocError('LC_NOT_FOUND');
    }
    if (cur.rev !== rev) {
      throw new TradeDocError('REV_CONFLICT', null, { current_rev: cur.rev });
    }

    const merged = { ...cur, ...patch };
    assertLcDates(merged);

    const nextRev = cur.rev + 1;
    const updateData = {
      ...patch,
      updated_at: nowMs,
      updated_by: actor.uid,
      rev: nextRev,
    };

    t.update(lcRef, updateData);
    return { ...merged, ...updateData };
  });

  return {
    status: 200,
    body: { lc: toLcView(lcId, updatedDoc) },
  };
}
