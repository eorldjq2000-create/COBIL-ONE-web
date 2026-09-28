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
    const trimmed = p.rank.trim();
    if (Object.prototype.hasOwnProperty.call(RANK_PERMISSION_LEVELS, trimmed)) {
      return RANK_PERMISSION_LEVELS[trimmed];
    }
  }

  return 1;
}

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

  let matrixRank = '사원';
  if (typeof p.rank === 'string' && p.rank.trim() !== '') {
    const trimmed = p.rank.trim();
    if (Object.prototype.hasOwnProperty.call(RANK_PERMISSION_LEVELS, trimmed)) {
      matrixRank = trimmed;
    }
  }

  if (matrix && typeof matrix === 'object' && Object.prototype.hasOwnProperty.call(matrix, matrixRank)) {
    const row = (matrix as any)[matrixRank];
    if (row && typeof row === 'object' && typeof row[key] === 'boolean') {
      return row[key];
    }
  }

  const def = VIEW_DEFAULTS[key];
  if (def.pairWriteKey) {
    const hasCustomWrite = custom && typeof custom === 'object' && typeof custom[def.pairWriteKey] === 'boolean';
    if (hasCustomWrite) {
      if (custom[def.pairWriteKey] === true) {
        return true;
      }
    } else {
      if (matrix && typeof matrix === 'object' && Object.prototype.hasOwnProperty.call(matrix, matrixRank)) {
        const row = (matrix as any)[matrixRank];
        if (row && typeof row === 'object' && row[def.pairWriteKey] === true) {
          return true;
        }
      }
    }
  }

  if (def.pairIndividualKey) {
    if (custom && typeof custom === 'object' && custom[def.pairIndividualKey] === true) {
      return true;
    }
  }

  return rankLevelOf(p) >= def.minLevel;
}
