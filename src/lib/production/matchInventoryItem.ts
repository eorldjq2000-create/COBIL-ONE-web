export interface MatchableItem {
  id?: string;
  sku_code?: string;
  item_name?: string;
  name?: string;
}

export interface MatchTarget {
  sku_code?: string | null;
  name?: string | null;
}

export interface MatchOptions {
  allowNotFound?: boolean;
}

function normalizeSku(sku?: string | null): string {
  return (sku ?? '').replace(/\s+/g, '').toUpperCase();
}

/**
 * 재고 품목 목록에서 SKU 우선, 이름 보조로 대상 품목을 검색합니다.
 * - SKU가 제공된 경우: 공백 제거·대소문자 무시로 sku_code 일치 항목 검색.
 *   - 2개 이상 일치 시 모호성 에러 throw.
 *   - 0개 일치 시 이름으로 폴백하지 않고 에러 throw (오차감 방지).
 *     (단, options.allowNotFound가 true이면 null 반환)
 * - SKU가 없거나 빈 문자열인 경우: item_name 일치 항목 검색.
 */
export function matchInventoryItem<T extends MatchableItem>(
  items: T[],
  target: MatchTarget,
  options?: MatchOptions
): T | null {
  const normTargetSku = normalizeSku(target.sku_code);
  const targetName = (target.name ?? '').trim();

  if (normTargetSku.length > 0) {
    const skuMatches = items.filter((item) => normalizeSku(item.sku_code) === normTargetSku);

    if (skuMatches.length > 1) {
      const label = targetName || target.sku_code || '품목';
      throw new Error(`[${label}] SKU '${target.sku_code}'에 해당하는 품목이 중복되어 모호합니다.`);
    }

    if (skuMatches.length === 1) {
      return skuMatches[0];
    }

    if (options?.allowNotFound) {
      return null;
    }

    const label = targetName || target.sku_code || '품목';
    throw new Error(`[${label}] SKU '${target.sku_code}'에 해당하는 품목을 찾을 수 없습니다.`);
  }

  if (targetName.length > 0) {
    const nameMatch = items.find((item) => {
      const itemName = (item.item_name || item.name || '').trim();
      return itemName === targetName;
    });

    return nameMatch ?? null;
  }

  return null;
}
