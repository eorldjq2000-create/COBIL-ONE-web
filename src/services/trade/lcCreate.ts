import { createHash } from 'crypto';
import { TradeDocError, lettersOfCreditCol, tradeIdemCol } from '@/lib/trade/tradeDocModel';
import { parseIdempotencyKey } from '@/lib/logistics/idempotencyKey';
import { actorBranchUid } from '@/lib/branch/docBranch';
import { toLcView } from '@/lib/trade/lcView';
import { parseLcCreate, lcIdOf, lcRequestHash } from '@/lib/trade/lcInput';
import { resolveLcActor } from './lcAccess';

export async function createLetterOfCredit(
  db: any,
  actor: { uid: string; userData: any },
  rawBody: unknown,
  idemHeader: unknown,
  deps: { nowMs?: number } = {}
): Promise<{ status: 200 | 201; body: { lc: Record<string, unknown> } }> {
  const { cc } = await resolveLcActor(db, actor, 'sw');

  const idemParsed = parseIdempotencyKey(idemHeader);
  if (!idemParsed.ok) {
    throw new TradeDocError('INVALID_IDEMPOTENCY_KEY');
  }
  const key = idemParsed.key;

  const input = parseLcCreate(rawBody);
  const lcId = lcIdOf(cc, input.lc_number);
  const requestHash = lcRequestHash(input);
  const idemId = 'lc_create_' + createHash('sha256').update(`${cc}\0lc_create\0${key}`).digest('hex').slice(0, 32);
  const nowMs = deps.nowMs ?? Date.now();

  const result = await db.runTransaction(async (t: any) => {
    const idemRef = tradeIdemCol(db, cc).doc(idemId);
    const lcRef = lettersOfCreditCol(db, cc).doc(lcId);

    const [idemSnap, lcSnap] = await Promise.all([t.get(idemRef), t.get(lcRef)]);

    if (idemSnap && idemSnap.exists) {
      const idemData = idemSnap.data();
      if (idemData?.request_hash === requestHash) {
        if (!lcSnap || !lcSnap.exists) {
          throw new TradeDocError('LC_NOT_FOUND');
        }
        return { replay: true, doc: lcSnap.data() };
      }
      throw new TradeDocError('IDEMPOTENCY_MISMATCH');
    }

    if (lcSnap && lcSnap.exists) {
      throw new TradeDocError('LC_EXISTS');
    }

    const branchUid = actorBranchUid(actor.userData);
    const { lc_number, ...fields } = input;
    const doc = {
      lc_number,
      ...fields,
      rev: 1,
      archived_at: null,
      branch_uid: branchUid,
      created_at: nowMs,
      created_by: actor.uid,
      updated_at: nowMs,
      updated_by: actor.uid,
    };

    t.set(lcRef, doc);
    t.set(idemRef, {
      schema: 'trade_v1',
      operation: 'lc_create',
      request_hash: requestHash,
      doc_id: lcId,
      created_at: nowMs,
      expires_at: nowMs + 30 * 86_400_000,
    });

    return { replay: false, doc };
  });

  return {
    status: result.replay ? 200 : 201,
    body: { lc: toLcView(lcId, result.doc) },
  };
}
