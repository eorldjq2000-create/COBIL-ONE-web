export interface ShortagePrRow {
  itemId: string;
  name: string;
  shortage?: number | null;
  quantity?: number;
  safety?: number | null;
  leadTimeDays?: number | null;
}

export interface PurchaseRequestBody {
  title: string;
  reason: string;
  needed_by: string;
  items: Array<{
    item_id: string;
    item_name: string;
    quantity: number;
  }>;
}

/**
 * 안전재고 값 검증: 유한 양수면 그 값, 아니면 null(미설정)
 */
export function safetyOf(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return raw;
  }
  return null;
}

/**
 * 부족 수량 계산: safety null 이면 null, 아니면 max(0, safety - max(0, quantity))
 */
export function shortageQty(quantity: unknown, safety: number | null): number | null {
  if (safety === null || safety === undefined) {
    return null;
  }
  const q = typeof quantity === 'number' && Number.isFinite(quantity) ? quantity : 0;
  const effQ = Math.max(0, q);
  return Math.max(0, safety - effQ);
}

/**
 * 구매요청 수량: shortageQty(또는 row.shortage)가 양수면 그 값, 아니면 1(품절·미설정도 최소 1개 요청)
 */
export function prQuantity(rowOrQty: ShortagePrRow | number | null | undefined): number {
  let val: number | null | undefined;
  if (typeof rowOrQty === 'object' && rowOrQty !== null) {
    val = rowOrQty.shortage;
  } else {
    val = rowOrQty;
  }
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
    return val;
  }
  return 1;
}

/**
 * KST 기준 날짜 문자열(YYYY-MM-DD)에 N일을 더하여 반환 (UTC 정오 기준 연산으로 타임존 왜곡 방지)
 */
export function addDaysToKstDate(dateStr: string, days: number): string {
  const [year, month, day] = dateStr.split('-').map(Number);
  const d = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  d.setUTCDate(d.getUTCDate() + days);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dt = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${dt}`;
}

/**
 * 구매요청 Body 생성: rows 최대 50개, needed_by = todayKst + (선택 행의 max leadTimeDays 또는 7일)
 */
export function buildPrBody(
  rows: ShortagePrRow[],
  todayKst: string
): PurchaseRequestBody {
  const leadTimes = rows
    .map((r) => r.leadTimeDays)
    .filter((d): d is number => typeof d === 'number' && Number.isFinite(d) && d >= 1);
  const days = leadTimes.length > 0 ? Math.max(...leadTimes) : 7;
  const needed_by = addDaysToKstDate(todayKst, days);
  return {
    title: '부족재고 보충 ' + todayKst,
    reason: '부족재고 화면에서 생성',
    needed_by,
    items: rows.slice(0, 50).map((r) => ({
      item_id: r.itemId,
      item_name: r.name,
      quantity: prQuantity(r),
    })),
  };
}

/**
 * 구매요청 생성 가능 여부 판정: 1~50개
 */
export function canCreatePr(selected: unknown[] | null | undefined): boolean {
  if (!Array.isArray(selected)) return false;
  return selected.length >= 1 && selected.length <= 50;
}
