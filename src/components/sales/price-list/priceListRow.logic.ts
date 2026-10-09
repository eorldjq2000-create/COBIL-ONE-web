export type PeriodRowAction =
  | { kind: 'CONTRACT'; contractId: string; contractNo: string }
  | { kind: 'EDITABLE'; resumed: boolean };

export interface PeriodActionInput {
  version?: number;
  contract_id?: string | null;
  contract_no?: string | null;
  resumed_by_contract?: string | null;
}

/**
 * 단가표 기간 줄의 액션 분기 로직 (순수 함수)
 * - contract_id, contract_no 가 둘 다 비어 있지 않은 문자열이면 CONTRACT (계약 배지)
 * - 그 외는 EDITABLE (수정/삭제 버튼, resumed_by_contract 존재 시 resumed true)
 */
export function periodRowActions(period?: PeriodActionInput | null): PeriodRowAction {
  const contractId = typeof period?.contract_id === 'string' ? period.contract_id.trim() : undefined;
  const contractNo = typeof period?.contract_no === 'string' ? period.contract_no.trim() : undefined;

  if (contractId && contractNo) {
    return {
      kind: 'CONTRACT',
      contractId,
      contractNo,
    };
  }

  const resumed = Boolean(
    typeof period?.resumed_by_contract === 'string' && period.resumed_by_contract.trim().length > 0
  );

  return {
    kind: 'EDITABLE',
    resumed,
  };
}
