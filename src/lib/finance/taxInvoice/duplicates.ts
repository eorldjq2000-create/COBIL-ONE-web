export interface DuplicateCheckTarget {
  id?: string;
  corp_num?: string;
  buyer_corp_num?: string;
  write_date?: string;
  date?: string;
  supply_amount?: number;
  buyer_snapshot?: { corp_num?: string };
}

export interface CandidateInvoiceDocument {
  id?: string;
  corp_num?: string;
  buyer_corp_num?: string;
  write_date?: string;
  date?: string;
  supply_amount?: number;
  buyer_snapshot?: { corp_num?: string };
  is_test?: boolean;
  provider_env?: string;
  [key: string]: unknown;
}

function normalizeCorpNum(doc?: DuplicateCheckTarget | CandidateInvoiceDocument): string {
  if (!doc) return '';
  const raw = doc.buyer_corp_num || doc.corp_num || doc.buyer_snapshot?.corp_num || '';
  return String(raw).replace(/[-\s]/g, '');
}

function normalizeDate(doc?: DuplicateCheckTarget | CandidateInvoiceDocument): string {
  if (!doc) return '';
  const raw = doc.write_date || doc.date || '';
  return String(raw).replace(/[-\s]/g, '');
}

/**
 * 전자세금계산서 중복 발행 후보 판정 순수 함수 (D13)
 * - 같은 사업자번호 · 같은 작성일 · 같은 공급가액만 후보
 * - 하나라도 다르면 후보 아님
 * - 시험(is_test === true 또는 provider_env in [mock, test]) 문서는 후보 제외
 */
export function findDuplicateCandidates<T extends CandidateInvoiceDocument>(
  target: DuplicateCheckTarget,
  candidates: T[]
): T[] {
  const targetBizNo = normalizeCorpNum(target);
  const targetDate = normalizeDate(target);
  const targetSupply = target.supply_amount;

  if (!targetBizNo || !targetDate || typeof targetSupply !== 'number') {
    return [];
  }

  return candidates.filter((cand) => {
    // 1. 타겟 본인은 제외
    if (target.id && cand.id === target.id) {
      return false;
    }

    // 2. 시험 문서는 완전 제외
    if (cand.is_test || cand.provider_env === 'mock' || cand.provider_env === 'test') {
      return false;
    }

    // 3. 사업자번호 일치 확인
    const candBizNo = normalizeCorpNum(cand);
    if (!candBizNo || candBizNo !== targetBizNo) {
      return false;
    }

    // 4. 작성일 일치 확인
    const candDate = normalizeDate(cand);
    if (!candDate || candDate !== targetDate) {
      return false;
    }

    // 5. 공급가액 일치 확인
    if (cand.supply_amount !== targetSupply) {
      return false;
    }

    return true;
  });
}
