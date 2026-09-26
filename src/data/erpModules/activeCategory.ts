import { ErpCategoryDef, CategoryGroup, CategoryItem } from './types';

export interface ActiveCategoryResult {
  categoryKey: string;
  groupKey: string;
  category: ErpCategoryDef;
  group: CategoryGroup;
  item?: CategoryItem;
}

export function isSubItemActive(
  subHref: string,
  pathname: string,
  activeTab: string | null = null
): boolean {
  const [basePath, targetQuery] = subHref.split('?');

  if (basePath === '/scm' && pathname.startsWith('/orders/')) {
    const orderTab = pathname.replace('/orders/', '');
    const params = new URLSearchParams(targetQuery || '');
    const targetTab = params.get('tab');
    if (targetTab && (orderTab === targetTab || orderTab.startsWith(targetTab))) {
      return true;
    }
  }

  if (pathname !== basePath && !pathname.startsWith(basePath + '/')) {
    return false;
  }

  if (!targetQuery) {
    if (activeTab) return false;
    return pathname === basePath;
  }

  const params = new URLSearchParams(targetQuery);
  const targetTab = params.get('tab');

  if (pathname === `${basePath}/${targetTab}`) {
    return true;
  }

  return activeTab === targetTab;
}

export function findActiveCategory(
  categories: ErpCategoryDef[],
  pathname: string,
  activeTab: string | null = null
): ActiveCategoryResult | null {
  // (1) 정확 일치 항목
  for (const cat of categories) {
    for (const group of cat.groups || []) {
      for (const item of group.items || []) {
        if (item.href && isSubItemActive(item.href, pathname, activeTab)) {
          return {
            categoryKey: cat.key,
            groupKey: group.key,
            category: cat,
            group,
            item,
          };
        }
      }
    }
  }

  // (2) 없으면 pathname이 항목 href 경로부(쿼리 항목은 {경로부}/{tab 값} 포함)로 시작하는 가장 긴 일치의 분류·그룹
  // 동률이면 쿼리 없는 항목보다 탭 일치 항목 우선
  let bestMatch: {
    categoryKey: string;
    groupKey: string;
    category: ErpCategoryDef;
    group: CategoryGroup;
    item: CategoryItem;
    matchedLength: number;
    isTab: boolean;
  } | null = null;

  for (const cat of categories) {
    for (const group of cat.groups || []) {
      for (const item of group.items || []) {
        if (!item.href) continue;
        const [rawBase, targetQuery] = item.href.split('?');
        const basePath = rawBase.trim();
        if (!basePath || basePath === '/') continue;

        const candidates: Array<{ path: string; isTab: boolean }> = [];
        if (targetQuery) {
          const params = new URLSearchParams(targetQuery);
          const tab = params.get('tab');
          if (tab) {
            const tabPath = `${basePath.replace(/\/$/, '')}/${tab.replace(/^\//, '')}`;
            candidates.push({ path: tabPath, isTab: true });
          }
        }
        candidates.push({ path: basePath, isTab: false });

        for (const candidate of candidates) {
          const matches =
            pathname === candidate.path ||
            pathname.startsWith(candidate.path.endsWith('/') ? candidate.path : candidate.path + '/');

          if (matches) {
            const isBetter =
              !bestMatch ||
              candidate.path.length > bestMatch.matchedLength ||
              (candidate.path.length === bestMatch.matchedLength && candidate.isTab && !bestMatch.isTab);

            if (isBetter) {
              bestMatch = {
                categoryKey: cat.key,
                groupKey: group.key,
                category: cat,
                group,
                item,
                matchedLength: candidate.path.length,
                isTab: candidate.isTab,
              };
            }
          }
        }
      }
    }
  }

  if (bestMatch) {
    return {
      categoryKey: bestMatch.categoryKey,
      groupKey: bestMatch.groupKey,
      category: bestMatch.category,
      group: bestMatch.group,
      item: bestMatch.item,
    };
  }

  // (3) 없으면 null
  return null;
}
