import { COMWEL_ACQ_2026 } from './COMWEL_ACQ_2026';
import { COMWEL_LOSE_2026 } from './COMWEL_LOSE_2026';
import { COMWEL_WAGE_TOTAL_2026 } from './COMWEL_WAGE_TOTAL_2026';
import { COMWEL_DAILY_WORK_2026 } from './COMWEL_DAILY_WORK_2026';
import { NPS_ACQ_2026 } from './NPS_ACQ_2026';
import { NPS_LOSE_2026 } from './NPS_LOSE_2026';
import { NHIS_ACQ_2026 } from './NHIS_ACQ_2026';
import { NHIS_LOSE_2026 } from './NHIS_LOSE_2026';
import { NTS_WITHHOLDING_2026 } from './NTS_WITHHOLDING_2026';
import type { FilingAgency, FilingFormDef, FilingKind } from './types';

export * from './types';
export * from './submitGuides';
export {
  COMWEL_ACQ_2026,
  COMWEL_LOSE_2026,
  COMWEL_WAGE_TOTAL_2026,
  COMWEL_DAILY_WORK_2026,
  NPS_ACQ_2026,
  NPS_LOSE_2026,
  NHIS_ACQ_2026,
  NHIS_LOSE_2026,
  NTS_WITHHOLDING_2026,
};

export const FILING_FORMS: readonly FilingFormDef[] = [
  COMWEL_ACQ_2026,
  COMWEL_LOSE_2026,
  COMWEL_WAGE_TOTAL_2026,
  COMWEL_DAILY_WORK_2026,
  NPS_ACQ_2026,
  NPS_LOSE_2026,
  NHIS_ACQ_2026,
  NHIS_LOSE_2026,
  NTS_WITHHOLDING_2026,
];

/**
 * H8 게이트: 검증된 서식은 정식 evidence 및 합격 결과가 필수
 */
export function assertVerifiedHasEvidence(def: FilingFormDef): void {
  if (!def.verified) {
    return;
  }
  if (!def.evidence) {
    throw new Error(`검증 완료 서식은 evidence가 필수입니다: ${def.id}`);
  }
  if (def.evidence.agency_result !== 'NO_ERROR') {
    throw new Error(
      `검증 증거의 agency_result는 'NO_ERROR'여야 합니다: ${def.id} (현재: ${def.evidence.agency_result})`
    );
  }
  if (def.evidence.company_kind !== 'SELF' && def.evidence.company_kind !== 'PILOT') {
    throw new Error(
      `검증 증거의 company_kind는 'SELF' 또는 'PILOT'이어야 합니다: ${def.id} (현재: ${def.evidence.company_kind})`
    );
  }
}

/**
 * 중복 적용 연도 검사 (동일 kind + agency 조합에서 연도 범위 중복 방지)
 */
export function assertNoOverlappingForms(forms: readonly FilingFormDef[]): void {
  for (let i = 0; i < forms.length; i++) {
    for (let j = i + 1; j < forms.length; j++) {
      const a = forms[i];
      const b = forms[j];
      if (a.kind === b.kind && a.agency === b.agency) {
        if (a.validFromYear <= b.validToYear && a.validToYear >= b.validFromYear) {
          throw new Error(
            `적용 연도 범위 중복 충돌: ${a.id}와 ${b.id}가 같은 kind(${a.kind}) 및 agency(${a.agency})에서 겹칩니다.`
          );
        }
      }
    }
  }
}

// 모듈 로드 시 무결성 검증
assertNoOverlappingForms(FILING_FORMS);
FILING_FORMS.forEach(assertVerifiedHasEvidence);

/**
 * 서식 선택 (적용 연도 범위 안일 때만 반환, 범위 밖이면 null)
 */
export function pickForm(
  kind: FilingKind,
  agency: FilingAgency,
  baseYear: number
): FilingFormDef | null {
  const match = FILING_FORMS.find(
    (form) =>
      form.kind === kind &&
      form.agency === agency &&
      baseYear >= form.validFromYear &&
      baseYear <= form.validToYear
  );
  return match ?? null;
}

/**
 * 서식 ID로 조회
 */
export function getFormById(id: string): FilingFormDef | null {
  const match = FILING_FORMS.find((form) => form.id === id);
  return match ?? null;
}

/**
 * 특정 신고 종류(kind)에 해당하는 모든 서식 목록 조회
 */
export function listFormsFor(kind: FilingKind): FilingFormDef[] {
  return FILING_FORMS.filter((form) => form.kind === kind);
}
