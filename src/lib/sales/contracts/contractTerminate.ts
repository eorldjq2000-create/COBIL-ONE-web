import {
  type ClientPriceDoc, type PricePeriod, ClientPriceError,
  addDays, isValidDateString,
} from '../clientPrice';

export interface TerminateContractLine {
  line_no: number; item_id?: string; price_doc_id: string; price_version?: number; [k: string]: unknown;
}
export interface TerminateContractTarget {
  id: string; contract_no?: string; status: 'ACTIVE' | 'TERMINATED' | string;
  valid_from: string; valid_to: string; lines: TerminateContractLine[]; [k: string]: unknown;
}
export type TerminationLineAction = 'SHORTEN' | 'DELETE' | 'MISSING' | 'ALREADY_ENDED';
export interface TerminatedLinePlan {
  line_no: number; price_doc_id: string; action: TerminationLineAction;
  contract_period_version?: number; shortened_to?: string;
  resumed_period_adjusted?: { version: number; old_valid_from: string; new_valid_from: string };
}
export interface PlanTerminationResult {
  contract_id: string; terminated_on: string; line_plans: TerminatedLinePlan[];
  updated_price_docs: Array<{ id: string; periods: PricePeriod[]; rev: number }>;
}

export function planTermination(
  contract: TerminateContractTarget,
  priceDocs: ClientPriceDoc[],
  todayKst: string,
  terminateDate?: string
): PlanTerminationResult {
  if (contract.status !== 'ACTIVE') {
    throw new ClientPriceError('NOT_ACTIVE', '활성 상태인 계약만 해지할 수 있습니다.');
  }
  const effectiveTerminate = terminateDate ?? todayKst;
  if (!isValidDateString(effectiveTerminate)) {
    throw new ClientPriceError('INVALID_PERIOD', '해지일 형식이 올바르지 않습니다.');
  }
  if (effectiveTerminate < todayKst) {
    throw new ClientPriceError('TERMINATE_IN_PAST', '해지일은 오늘 이전일 수 없습니다.');
  }
  if (effectiveTerminate >= contract.valid_to) {
    throw new ClientPriceError('TERMINATE_AFTER_END', '해지일은 계약 종료일 이전이어야 합니다.');
  }

  const line_plans: TerminatedLinePlan[] = [];
  const updatedDocMap = new Map<string, { id: string; periods: PricePeriod[]; rev: number }>();

  for (const line of contract.lines) {
    const doc = priceDocs.find(d => d.id === line.price_doc_id);
    if (!doc) {
      line_plans.push({ line_no: line.line_no, price_doc_id: line.price_doc_id, action: 'MISSING' });
      continue;
    }

    const workingDoc = updatedDocMap.get(doc.id) ?? {
      id: doc.id,
      periods: doc.periods.map(p => ({ ...p })),
      rev: doc.rev,
    };

    const pIdx = workingDoc.periods.findIndex(p => p.contract_id === contract.id || (line.price_version !== undefined && p.version === line.price_version));
    if (pIdx === -1) {
      line_plans.push({ line_no: line.line_no, price_doc_id: line.price_doc_id, action: 'MISSING' });
      continue;
    }

    const p = workingDoc.periods[pIdx];
    let action: TerminationLineAction;
    let shortened_to: string | undefined;

    if (p.valid_from > effectiveTerminate) {
      action = 'DELETE';
      workingDoc.periods.splice(pIdx, 1);
    } else if (p.valid_to !== null && p.valid_to <= effectiveTerminate) {
      action = 'ALREADY_ENDED';
    } else {
      action = 'SHORTEN';
      shortened_to = effectiveTerminate;
      workingDoc.periods[pIdx] = { ...p, valid_to: effectiveTerminate };
    }

    let resumedAdjustment: { version: number; old_valid_from: string; new_valid_from: string } | undefined;
    const rIdx = workingDoc.periods.findIndex(pItem => pItem.resumed_by_contract === contract.id);
    if (rIdx !== -1) {
      const rPeriod = workingDoc.periods[rIdx];
      const newFrom = addDays(effectiveTerminate, 1);
      resumedAdjustment = { version: rPeriod.version, old_valid_from: rPeriod.valid_from, new_valid_from: newFrom };
      workingDoc.periods[rIdx] = { ...rPeriod, valid_from: newFrom };
    }

    workingDoc.rev += 1;
    updatedDocMap.set(doc.id, workingDoc);

    line_plans.push({
      line_no: line.line_no,
      price_doc_id: line.price_doc_id,
      action,
      contract_period_version: p.version,
      shortened_to,
      resumed_period_adjusted: resumedAdjustment,
    });
  }

  return {
    contract_id: contract.id,
    terminated_on: effectiveTerminate,
    line_plans,
    updated_price_docs: Array.from(updatedDocMap.values()),
  };
}
