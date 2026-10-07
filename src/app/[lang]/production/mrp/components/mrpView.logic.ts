import { ExplodedMaterial } from '@/lib/mrp/bomExplosionEngine';

export interface MrpMaterial extends ExplodedMaterial {
  vendorStatus?: string;
  leadTimeAssumed?: boolean;
}

export interface MrpFlags {
  cycleProductCodes?: string[];
  unmatchedItems?: string[];
  openPoTruncated?: boolean;
  unresolvedVendorItems?: string[];
  leadTimeAssumedItems?: string[];
}

export type WarningKind = 'CYCLE' | 'UNMATCHED' | 'PO_TRUNCATED' | 'VENDOR' | 'LEADTIME';

export interface MrpWarning {
  kind: WarningKind;
  count: number;
  items: string[];
}

export interface MaterialVendorLike {
  vendorStatus?: string;
  preferredVendorId?: string;
  preferredVendorName?: string;
}

export interface PoResultLike {
  createdPoCount?: number;
  excludedCount?: number;
  excludedItems?: string[];
}

/**
 * flags와 cycleItems로부터 화면에 표시할 경고 목록을 생성한다.
 * 비어 있는 항목은 제외하며, flags가 없으면 [] 반환.
 */
export function buildWarnings(
  flags?: MrpFlags | null,
  cycleItems?: string[] | null
): MrpWarning[] {
  if (!flags) {
    return [];
  }

  const warnings: MrpWarning[] = [];

  // 1. CYCLE: cycleItems와 flags.cycleProductCodes의 합집합 중복 제거
  const cycleList = Array.from(
    new Set([
      ...(Array.isArray(cycleItems) ? cycleItems : []),
      ...(Array.isArray(flags.cycleProductCodes) ? flags.cycleProductCodes : []),
    ])
  ).filter(Boolean);

  if (cycleList.length > 0) {
    warnings.push({
      kind: 'CYCLE',
      count: cycleList.length,
      items: cycleList,
    });
  }

  // 2. UNMATCHED: 재고 미매칭 품목
  const unmatched = Array.isArray(flags.unmatchedItems) ? flags.unmatchedItems.filter(Boolean) : [];
  if (unmatched.length > 0) {
    warnings.push({
      kind: 'UNMATCHED',
      count: unmatched.length,
      items: unmatched,
    });
  }

  // 3. PO_TRUNCATED: 열린 발주 목록 상한 초과 잘림
  if (Boolean(flags.openPoTruncated)) {
    warnings.push({
      kind: 'PO_TRUNCATED',
      count: 1,
      items: [],
    });
  }

  // 4. VENDOR: 거래처 미지정 자재
  const unresolvedVendors = Array.isArray(flags.unresolvedVendorItems)
    ? flags.unresolvedVendorItems.filter(Boolean)
    : [];
  if (unresolvedVendors.length > 0) {
    warnings.push({
      kind: 'VENDOR',
      count: unresolvedVendors.length,
      items: unresolvedVendors,
    });
  }

  // 5. LEADTIME: 리드타임 기본값 추정 자재
  const leadTimes = Array.isArray(flags.leadTimeAssumedItems)
    ? flags.leadTimeAssumedItems.filter(Boolean)
    : [];
  if (leadTimes.length > 0) {
    warnings.push({
      kind: 'LEADTIME',
      count: leadTimes.length,
      items: leadTimes,
    });
  }

  return warnings;
}

/**
 * 자재 행의 거래처 라벨을 반환한다.
 * vendorStatus === '거래처 미지정' 또는 preferredVendorId 없음 → unassigned: true, text: ''
 */
export function vendorLabel(m?: MaterialVendorLike | null): { text: string; unassigned: boolean } {
  if (!m) {
    return { text: '', unassigned: true };
  }

  if (m.vendorStatus === '거래처 미지정' || !m.preferredVendorId) {
    return { text: '', unassigned: true };
  }

  return {
    text: m.preferredVendorName || '',
    unassigned: false,
  };
}

/**
 * 발주 생성 결과의 생성 건수, 제외 건수, 제외 품목 요약을 반환한다.
 */
export function poResultSummary(data?: PoResultLike | null): {
  created: number;
  excluded: number;
  excludedItems: string[];
} {
  return {
    created: Number(data?.createdPoCount) || 0,
    excluded: Number(data?.excludedCount) || 0,
    excludedItems: Array.isArray(data?.excludedItems) ? data.excludedItems : [],
  };
}
