import { isAddonModule } from '../subscription/moduleCatalog';

export interface ReconcileActiveModulesParams {
  existingActiveModules?: Record<string, any> | null;
  newActiveModules: Record<string, any>;
  selectedModules?: Record<string, unknown> | null;
  isMidTerm?: boolean;
}

/**
 * 구독 결제 시 activeModules 조정:
 * - isMidTerm === true: 기존 activeModules 유지한 채 새 모듈 병합 (일할 추가)
 * - isMidTerm !== true (기본/갱신/만료후 결제):
 *   1) 기본 모듈은 이번 결제(newActiveModules)로 교체 (옛 기본 모듈은 제거)
 *   2) 옛 값의 addon_* 은 보존하되, 이번 결제에서 명시적 false 면 제거
 *   3) 이번 결제에 포함된 addon_* 은 새 값으로 반영
 */
export function reconcileActiveModules({
  existingActiveModules,
  newActiveModules,
  selectedModules,
  isMidTerm = false,
}: ReconcileActiveModulesParams): Record<string, any> {
  if (isMidTerm) {
    return {
      ...(existingActiveModules || {}),
      ...newActiveModules,
    };
  }

  const result: Record<string, any> = {};

  if (existingActiveModules) {
    for (const [key, val] of Object.entries(existingActiveModules)) {
      if (isAddonModule(key) || key.startsWith('addon_')) {
        if (selectedModules && selectedModules[key] === false) {
          // 명시적 false 이면 해지 (제거)
          continue;
        }
        result[key] = val;
      }
    }
  }

  for (const [key, val] of Object.entries(newActiveModules)) {
    result[key] = val;
  }

  return result;
}
