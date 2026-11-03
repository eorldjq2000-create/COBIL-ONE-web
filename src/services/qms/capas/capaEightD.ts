// CAPA PATCH 의 8D 갱신 필드 화이트리스트·형식 검증 (route.ts 에서 분리, 동작 그대로)
const ARRAY_8D_KEYS = new Set(['d1_team', 'd4_root_cause_5why']);
const STRING_8D_KEYS = new Set([
  'd2_problem',
  'd3_containment',
  'd5_corrective_action',
  'd6_implementation_plan',
  'd7_prevent_recurrence',
]);
const ALLOWED_8D_KEYS = new Set([...ARRAY_8D_KEYS, ...STRING_8D_KEYS]);

export type Sanitized8D = Record<string, string | string[]>;

/** 허용되지 않은 키는 건너뛰고, 형식이 틀린 허용 키가 있으면 null (호출부가 INVALID_8D_FIELD 400 응답) */
export function sanitizeEightDUpdates(eightDUpdates: unknown): Sanitized8D | null {
  const sanitized8D: Sanitized8D = {};
  if (eightDUpdates && typeof eightDUpdates === 'object' && !Array.isArray(eightDUpdates)) {
    for (const [key, val] of Object.entries(eightDUpdates)) {
      if (!ALLOWED_8D_KEYS.has(key)) {
        continue;
      }
      if (ARRAY_8D_KEYS.has(key)) {
        if (!Array.isArray(val) || !val.every((item) => typeof item === 'string')) {
          return null;
        }
        sanitized8D[key] = val;
      } else if (STRING_8D_KEYS.has(key)) {
        if (typeof val !== 'string' || val.length > 2000) {
          return null;
        }
        sanitized8D[key] = val;
      }
    }
  }
  return sanitized8D;
}
