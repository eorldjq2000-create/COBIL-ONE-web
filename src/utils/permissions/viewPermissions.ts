import { RANK_PERMISSION_LEVELS } from '@/lib/noticePermission';
import type { RankPermissionMatrix } from './types';

export type ViewKey =
  | 'canViewWarehouse'
  | 'canViewApproval'
  | 'canViewSales'
  | 'canViewProduction'
  | 'canViewLogistics'
  | 'canViewFinance'
  | 'canViewHR';

export const VIEW_KEYS: readonly ViewKey[] = [
  'canViewWarehouse',
  'canViewApproval',
  'canViewSales',
  'canViewProduction',
  'canViewLogistics',
  'canViewFinance',
  'canViewHR',
] as const;

export const VIEW_DEFAULTS: Record<
  ViewKey,
  { minLevel: number; pairWriteKey?: string; pairIndividualKey?: string }
> = {
  canViewWarehouse:  { minLevel: 1, pairWriteKey: 'canManageWarehouse' }, // 기본 모듈(core) — 기본 허용
  canViewApproval:   { minLevel: 1 },                                      // 결재 상신에 필요해 기본 허용(클로드 결정)
  canViewSales:      { minLevel: 99, pairWriteKey: 'canWriteSales' },      // 유료 모듈 — 대표만, 권한표로 켬
  canViewProduction: { minLevel: 99, pairWriteKey: 'canWriteProduction' },
  canViewLogistics:  { minLevel: 99, pairWriteKey: 'canApproveOrders' },
  canViewFinance:    { minLevel: 99, pairWriteKey: 'canWriteFinance' },
  canViewHR:         { minLevel: 99, pairIndividualKey: 'canViewAllPayroll' },
};

const VIEW_KEY_SET = new Set<string>(VIEW_KEYS);

export function isViewKey(k: unknown): k is ViewKey {
  return typeof k === 'string' && VIEW_KEY_SET.has(k);
}

export function rankLevelOf(p: any): number {
  if (!p || typeof p !== 'object') return 1;
  if (p.role === 'master') return 99;

  if (typeof p.rank === 'string') {
    if (Object.prototype.hasOwnProperty.call(RANK_PERMISSION_LEVELS, p.rank)) {
      return RANK_PERMISSION_LEVELS[p.rank];
    }
  }

  return 1;
}

// [보기 권한 판정] 정본: firestore.rules 및 tests/rules/viewMatrix.rules.test.ts 와 일치 필수
export function resolveViewPermission(
  p: any,
  matrix: RankPermissionMatrix | null | undefined,
  key: ViewKey
): boolean {
  if (!p || typeof p !== 'object') return false;
  if (p.role === 'master' || p.role === 'admin') return true;
  if (p.is_approved === false) return false;

  const custom = p.custom_permissions;
  if (custom && typeof custom === 'object') {
    if (typeof custom[key] === 'boolean') {
      return custom[key];
    }
  }

  const def = VIEW_DEFAULTS[key];

  // 1. 개인 짝 권한이 true 면 허용 (권한표의 보기 false 보다 앞섬)
  const pairKey = def.pairWriteKey ?? def.pairIndividualKey;
  if (pairKey && custom && typeof custom === 'object' && custom[pairKey] === true) {
    return true;
  }

  // 2. 권한표 행 룩업
  let matrixRank = '사원';
  if (typeof p.rank === 'string') {
    if (Object.prototype.hasOwnProperty.call(RANK_PERMISSION_LEVELS, p.rank)) {
      matrixRank = p.rank;
    }
  }

  let matrixRow = (matrix && typeof matrix === 'object' && Object.prototype.hasOwnProperty.call(matrix, matrixRank))
    ? (matrix as any)[matrixRank]
    : null;

  if (!matrixRow && matrix && typeof matrix === 'object' && Object.prototype.hasOwnProperty.call(matrix, '사원')) {
    matrixRow = (matrix as any)['사원'];
  }

  if (matrixRow && typeof matrixRow === 'object' && typeof matrixRow[key] === 'boolean') {
    return matrixRow[key];
  }

  // 3. 권한표 짝 (pairWriteKey 이고 개인 custom[pair] 가 bool 이 아닐 때만)
  if (def.pairWriteKey) {
    const hasCustomPairBool = custom && typeof custom === 'object' && typeof custom[def.pairWriteKey] === 'boolean';
    if (!hasCustomPairBool) {
      if (matrixRow && typeof matrixRow === 'object' && matrixRow[def.pairWriteKey] === true) {
        return true;
      }
    }
  }

  // 4. 직급 기본값
  return rankLevelOf(p) >= def.minLevel;
}
