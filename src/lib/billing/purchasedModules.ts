export const ALLOWED_MODULE_IDS = [
  'core',
  'scm',
  'production',
  'sales',
  'finance',
  'hr',
  'approval',
] as const;

export type AllowedModuleId = (typeof ALLOWED_MODULE_IDS)[number];

const ALLOWED_SET = new Set<string>(ALLOWED_MODULE_IDS);

/**
 * 선택된 모듈 객체({ core: true, scm: false, ... }) 또는 문자열 배열(['sales', 'core'])을 받아,
 * 허용된 모듈 id 중 유효(참)한 것만 사전순(오름차순)으로 정렬하여 반환합니다.
 * 알 수 없는 id나 falsy 값은 제외됩니다.
 */
export function toPurchasedModules(selected: unknown): string[] {
  if (!selected) {
    return [];
  }

  const result = new Set<string>();

  if (Array.isArray(selected)) {
    for (const item of selected) {
      if (typeof item === 'string' && ALLOWED_SET.has(item)) {
        result.add(item);
      }
    }
  } else if (typeof selected === 'object') {
    for (const [key, value] of Object.entries(selected as Record<string, unknown>)) {
      if (ALLOWED_SET.has(key) && Boolean(value)) {
        result.add(key);
      }
    }
  }

  return Array.from(result).sort();
}
