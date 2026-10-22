import { TradeDocError } from '@/lib/trade/tradeDocModel';
import { loadVisibleDoc } from './tradeDocQuery';
import { checkRateLimit } from '@/lib/rateLimit';
import { CustomsTrackingResult } from '@/lib/trade/customsTracking';

const BL_NUMBER_REGEX = /^[A-Za-z0-9][A-Za-z0-9 _/.-]{4,34}$/;

export async function getTradeTracking(
  db: any,
  actor: { uid: string; userData: any },
  docId: string,
  deps: { fetchTracking: (blNumber: string) => Promise<CustomsTrackingResult>; nowMs?: number }
): Promise<{ status: 200; body: { bl_number: string; tracking: CustomsTrackingResult } }> {
  const { cc, access, d } = await loadVisibleDoc(db, actor, docId);

  if (!access.v) {
    throw new TradeDocError('FORBIDDEN');
  }

  if (d.doc_type !== 'BL') {
    throw new TradeDocError('INVALID_STATUS');
  }

  if (d.status !== 'CONFIRMED') {
    throw new TradeDocError('NOT_CONFIRMED');
  }

  const raw = d.fields?.bl_number?.value;
  if (typeof raw !== 'string') {
    throw new TradeDocError('INVALID_STATUS');
  }
  const blNumber = raw.trim();
  if (!BL_NUMBER_REGEX.test(blNumber)) {
    throw new TradeDocError('INVALID_STATUS');
  }

  const rateKey = `trade:tracking:u:${cc}:${actor.uid}`;
  const rl = await checkRateLimit(rateKey, 20, 600);
  if (!rl.success) {
    const nowMs = deps.nowMs ?? Date.now();
    const retryAfterSec = Math.max(1, Math.ceil((rl.reset - nowMs) / 1000));
    throw new TradeDocError('RATE_LIMITED', retryAfterSec);
  }

  let tracking: CustomsTrackingResult;
  try {
    tracking = await deps.fetchTracking(blNumber);
  } catch (err) {
    if (err instanceof TradeDocError) throw err;
    throw new TradeDocError('TRACKING_UNAVAILABLE');
  }

  return {
    status: 200,
    body: { bl_number: blNumber, tracking },
  };
}
