import { isLotItem, LotGuardError } from './lotGuard';
import { readLotGuardCtxInTx } from './lotGuardCtx';
import { normalizeLotLines } from './lotDto';

/**
 * LOT 이 아닌 품목에 lots 가 전달되었는지 검증한다.
 * isLotItem(item) 이 false 인데 lots 가 전달되었으면 400 LOT_NOT_TRACKED 를 던진다.
 *
 * @param item 품목 데이터
 * @param rawLots lots 데이터
 */
export function assertLotsAllowed(item: any, rawLots?: any): void {
  if (isLotItem(item)) return;
  if (!rawLots) return;
  if (Array.isArray(rawLots) && rawLots.length === 0) return;
  throw new LotGuardError('LOT_NOT_TRACKED', 400);
}


/**
 * 트랜잭션 안에서 LOT 가드 컨텍스트를 읽는다.
 * 반드시 트랜잭션 읽기 단계(쓰기 전)에서만 호출해야 한다.
 *
 * @param tx Firestore Transaction
 * @param db Firestore instance
 * @param cc 회사 코드
 * @param listId 창고 ID
 * @param itemId 품목 ID
 * @param item 품목 데이터
 * @returns { lots: any[]; truncated: boolean } | undefined
 */
export async function readLotOutCtx(
  tx: any,
  db: any,
  cc: string,
  listId: string,
  itemId: string,
  item: any
): Promise<{ lots: any[]; truncated: boolean } | undefined> {
  if (!isLotItem(item)) {
    return undefined;
  }
  return await readLotGuardCtxInTx(tx, db, cc, listId, itemId);
}

/**
 * 요청 본문에서 LOT 계획을 정규화하여 생성한다.
 * lots 가 없으면 undefined 반환.
 * lot_unassigned_qty 키가 있으면 normalizeLotLines 가 400(LOT_UNASSIGNED_NOT_ALLOWED)을 던진다.
 *
 * @param rawLots lots 배열 또는 라인/본문 객체
 * @param rawLine 보조 라인/본문 객체 (선택)
 */
export function lotPlanFromBody(
  rawLots?: any,
  rawLine?: any
): { consumes: Array<{ lot_id: string; qty: number }>; unassigned_qty: number } | undefined {
  if (!rawLots && (!rawLine || typeof rawLine !== 'object' || !('lot_unassigned_qty' in rawLine))) {
    return undefined;
  }

  let lineInput: any;
  if (rawLine && typeof rawLine === 'object') {
    lineInput = [{ lots: rawLots, ...('lot_unassigned_qty' in rawLine ? { lot_unassigned_qty: rawLine.lot_unassigned_qty } : {}) }];
  } else if (typeof rawLots === 'object' && !Array.isArray(rawLots)) {
    if ('lines' in rawLots) {
      lineInput = rawLots;
    } else {
      lineInput = [rawLots];
    }
  } else if (Array.isArray(rawLots)) {
    if (rawLots.length === 0 && !('lot_unassigned_qty' in rawLots)) {
      return undefined;
    }
    const hasLineFormat = rawLots.some((x: any) => x && typeof x === 'object' && ('lots' in x || 'lot_unassigned_qty' in x));
    if (hasLineFormat) {
      lineInput = rawLots;
    } else {
      lineInput = [{ lots: rawLots, ...(typeof rawLots === 'object' && 'lot_unassigned_qty' in rawLots ? { lot_unassigned_qty: (rawLots as any).lot_unassigned_qty } : {}) }];
    }
  } else {
    return undefined;
  }

  const { aggregatedLots } = normalizeLotLines(lineInput);
  if ((!rawLots || (Array.isArray(rawLots) && rawLots.length === 0)) && aggregatedLots.length === 0) {
    return undefined;
  }

  return {
    consumes: aggregatedLots,
    unassigned_qty: 0,
  };
}

/**
 * LOT 입력이 있을 때만 정규화 문자열을 반환하고, 없으면 '' 반환 (D20 기존 요청 해시 불변).
 *
 * @param rawLots lots 배열 또는 라인/본문 객체
 */
export function lotHashPart(rawLots?: any): string {
  if (!rawLots) return '';
  if (Array.isArray(rawLots) && rawLots.length === 0) return '';
  try {
    const plan = lotPlanFromBody(rawLots);
    if (!plan || plan.consumes.length === 0) return '';
    const sorted = [...plan.consumes].sort((a, b) => a.lot_id.localeCompare(b.lot_id));
    return JSON.stringify(sorted);
  } catch {
    return '';
  }
}
