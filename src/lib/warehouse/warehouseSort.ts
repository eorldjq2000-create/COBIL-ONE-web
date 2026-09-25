/**
 * COBIL-ONE Warehouse List Natural Sorter
 * 1순위: 공통/공용
 * 2순위: 본사/HQ
 * 3순위: 기타 지점 (지점명 ㄱㄴㄷ순)
 * 동일 지점 내: 창고명 ㄱㄴㄷ + 자연어 숫자순 (1창고 -> 2창고 -> 10창고)
 */

import { isHqBranch } from '@/lib/branch/isHqBranch';

export interface SortableWarehouse {
  branch_id?: string | null;
  list_name: string;
  [key: string]: any;
}

export function getBranchPriority(branchId: string | null | undefined): number {
  if (!branchId) return 1;
  const normalized = branchId.trim().toUpperCase();
  if (normalized === '공통' || normalized === '공용' || normalized === 'COMMON') return 1;
  if (isHqBranch(branchId)) return 2;
  return 3;
}

export function sortWarehouseLists<T extends SortableWarehouse>(lists: T[]): T[] {
  return [...lists].sort((a, b) => {
    const priorityA = getBranchPriority(a.branch_id);
    const priorityB = getBranchPriority(b.branch_id);

    if (priorityA !== priorityB) {
      return priorityA - priorityB;
    }

    // priority가 3인 경우 지점명 먼저 ㄱㄴㄷ순 정렬
    const branchA = (a.branch_id || '').trim();
    const branchB = (b.branch_id || '').trim();

    if (priorityA === 3 && branchA !== branchB) {
      return branchA.localeCompare(branchB, 'ko', { numeric: true });
    }

    // 동일 지점 내에서는 창고명 ㄱㄴㄷ순 (자연어 숫자 정렬 포함)
    const nameA = (a.list_name || '').replace(/^\[.*?\]\s*/, '').trim();
    const nameB = (b.list_name || '').replace(/^\[.*?\]\s*/, '').trim();

    return nameA.localeCompare(nameB, 'ko', { numeric: true });
  });
}
