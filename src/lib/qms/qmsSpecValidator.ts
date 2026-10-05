import type { QmsSpecItem, QmsInspectionType, QmsAqlLevel, QmsAqlValue } from './qmsSpecTypes';

const VALID_INSPECTION_TYPES = new Set<QmsInspectionType>(['INCOMING', 'IN_PROCESS', 'FINAL_OUTGOING']);
const VALID_AQL_LEVELS = new Set<QmsAqlLevel>(['I', 'II', 'III']);
const VALID_AQL_VALUES = new Set<QmsAqlValue>([1.0, 2.5, 4.0]);

export function validateSpecItems(items: QmsSpecItem[]): { valid: boolean; error?: string } {
  if (!Array.isArray(items) || items.length === 0 || items.length > 30) {
    return { valid: false, error: '검사 항목은 1개 이상 30개 이하여야 합니다.' };
  }

  const nameSet = new Set<string>();
  const itemNoSet = new Set<number>();

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (!it || typeof it !== 'object') {
      return { valid: false, error: `항목 ${i + 1}의 데이터가 올바르지 않습니다.` };
    }

    if (!it.name || typeof it.name !== 'string' || it.name.trim().length === 0 || it.name.length > 40) {
      return { valid: false, error: `항목 ${i + 1}의 이름은 1~40자여야 합니다.` };
    }

    const trimmedName = it.name.trim();
    if (nameSet.has(trimmedName)) {
      return { valid: false, error: `중복된 항목명입니다: '${trimmedName}'` };
    }
    nameSet.add(trimmedName);

    const itemNo = Number(it.item_no ?? i + 1);
    if (!Number.isInteger(itemNo) || itemNo <= 0 || itemNoSet.has(itemNo)) {
      return { valid: false, error: `유효하지 않거나 중복된 항목 번호(#${itemNo})입니다.` };
    }
    itemNoSet.add(itemNo);

    if (it.type !== 'NUMERIC' && it.type !== 'PASS_FAIL') {
      return { valid: false, error: `항목 '${trimmedName}'의 유형은 NUMERIC 또는 PASS_FAIL이어야 합니다.` };
    }

    if (it.type === 'NUMERIC') {
      const hasLower = it.lower !== undefined && it.lower !== null;
      const hasUpper = it.upper !== undefined && it.upper !== null;
      if (!hasLower && !hasUpper) {
        return { valid: false, error: `수치형 항목 '${trimmedName}'은 하한값 또는 상한값 중 하나 이상 필수입니다.` };
      }
      if (hasLower && (typeof it.lower !== 'number' || !Number.isFinite(it.lower))) {
        return { valid: false, error: `항목 '${trimmedName}'의 하한값이 유효한 숫자가 아닙니다.` };
      }
      if (hasUpper && (typeof it.upper !== 'number' || !Number.isFinite(it.upper))) {
        return { valid: false, error: `항목 '${trimmedName}'의 상한값이 유효한 숫자가 아닙니다.` };
      }
      if (hasLower && hasUpper && it.lower! > it.upper!) {
        return { valid: false, error: `항목 '${trimmedName}'의 하한값(${it.lower})이 상한값(${it.upper})보다 큽니다.` };
      }
    } else {
      // 타입상 lower·upper 는 number | null | undefined — null 은 "지정 안 함"이다(측정형 분기 :42-43 과 같은 기준).
      if ((it.lower !== undefined && it.lower !== null) || (it.upper !== undefined && it.upper !== null)) {
        return { valid: false, error: `합/부형 항목 '${trimmedName}'은 하한/상한값을 지정할 수 없습니다.` };
      }
    }
  }

  return { valid: true };
}

export function validateSpecMeta(body: {
  item_key?: string;
  item_name?: string;
  inspection_type?: string;
  aql_level?: string;
  aql_value?: number;
}): { valid: boolean; error?: string } {
  if (!body.item_key || typeof body.item_key !== 'string' || !body.item_key.trim()) {
    return { valid: false, error: '품목 식별키(item_key)는 필수입니다.' };
  }
  if (!body.item_name || typeof body.item_name !== 'string' || !body.item_name.trim()) {
    return { valid: false, error: '품목명(item_name)은 필수입니다.' };
  }
  if (!body.inspection_type || !VALID_INSPECTION_TYPES.has(body.inspection_type as QmsInspectionType)) {
    return { valid: false, error: '유효한 검사 유형(INCOMING, IN_PROCESS, FINAL_OUTGOING)이 아닙니다.' };
  }
  if (body.aql_level && !VALID_AQL_LEVELS.has(body.aql_level as QmsAqlLevel)) {
    return { valid: false, error: '유효한 AQL 수준(I, II, III)이 아닙니다.' };
  }
  if (body.aql_value && !VALID_AQL_VALUES.has(body.aql_value as QmsAqlValue)) {
    return { valid: false, error: '유효한 AQL 수치(1.0, 2.5, 4.0)가 아닙니다.' };
  }
  return { valid: true };
}
