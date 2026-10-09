export type ContractDisplayStateType =
  | 'SCHEDULED'
  | 'ACTIVE_RUNNING'
  | 'EXPIRING'
  | 'EXPIRED'
  | 'TERMINATED';

export interface ContractDisplayStateResult {
  state: ContractDisplayStateType;
  days_left: number;
}

export interface ContractTargetSummary {
  status: string;
  valid_from: string;
  valid_to: string;
  [k: string]: unknown;
}

export interface ContractPrintLineInput {
  line_no: number;
  item_id?: string;
  item_name?: string;
  spec?: string;
  unit_price: number;
  quote_unit_price?: number;
  [k: string]: unknown;
}

export interface ContractPrintTarget {
  id?: string;
  contract_no?: string;
  quotation_no?: string;
  status?: string;
  valid_from: string;
  valid_to: string;
  client?: { name?: string; biz_no?: string; ceo?: string; address?: string };
  seller?: { company_name?: string; biz_no?: string; ceo_name?: string; address?: string; phone?: string };
  payment_terms?: string;
  delivery_terms?: string;
  special_terms?: string;
  signed_on?: string | null;
  terminated_on?: string | null;
  lines: ContractPrintLineInput[];
  [k: string]: unknown;
}

export interface ContractPrintLineModel {
  line_no: number;
  item_name: string;
  spec: string;
  unit_price: number;
  unit_price_formatted: string;
  quote_unit_price?: number;
  quote_unit_price_formatted?: string;
}

export interface ContractPrintModelResult {
  title: string;
  contract_no: string;
  quotation_no: string;
  period_text: string;
  valid_from: string;
  valid_to: string;
  buyer: { name: string; biz_no: string; ceo: string; address: string };
  seller: { company_name: string; biz_no: string; ceo_name: string; address: string; phone: string };
  payment_terms: string;
  delivery_terms: string;
  special_terms: string;
  fixed_notice: string;
  terminated_notice: string | null;
  signed_on_text: string | null;
  signed_on: string | null;
  lines: ContractPrintLineModel[];
  line_count: number;
}

function diffDays(from: string, to: string): number {
  return Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000);
}

export function contractDisplayState(contract: ContractTargetSummary, todayKst: string): ContractDisplayStateResult {
  if (contract.status === 'TERMINATED') {
    return { state: 'TERMINATED', days_left: 0 };
  }
  if (todayKst < contract.valid_from) {
    return { state: 'SCHEDULED', days_left: diffDays(todayKst, contract.valid_to) };
  }
  if (todayKst > contract.valid_to) {
    return { state: 'EXPIRED', days_left: diffDays(todayKst, contract.valid_to) };
  }

  const days_left = diffDays(todayKst, contract.valid_to);
  const state: ContractDisplayStateType = days_left <= 30 ? 'EXPIRING' : 'ACTIVE_RUNNING';
  return { state, days_left };
}

export function contractPrintModel(contract: ContractPrintTarget): ContractPrintModelResult {
  const numFmt = new Intl.NumberFormat('ko-KR');
  const lines: ContractPrintLineModel[] = contract.lines.map(line => ({
    line_no: line.line_no,
    item_name: line.item_name ?? '',
    spec: line.spec ?? '',
    unit_price: line.unit_price,
    unit_price_formatted: `${numFmt.format(line.unit_price)}원`,
    quote_unit_price: line.quote_unit_price,
    quote_unit_price_formatted: line.quote_unit_price !== undefined ? `${numFmt.format(line.quote_unit_price)}원` : undefined,
  }));

  const isTerminated = contract.status === 'TERMINATED' || Boolean(contract.terminated_on);
  const terminated_notice = isTerminated
    ? (contract.terminated_on ? `해지일 ${contract.terminated_on}` : '해지됨')
    : null;

  const signed_on_text = contract.signed_on ? `서명일: ${contract.signed_on}` : null;

  return {
    title: '단가 계약서',
    contract_no: contract.contract_no ?? '',
    quotation_no: contract.quotation_no ?? '',
    period_text: `${contract.valid_from} ~ ${contract.valid_to}`,
    valid_from: contract.valid_from,
    valid_to: contract.valid_to,
    buyer: {
      name: contract.client?.name ?? '',
      biz_no: contract.client?.biz_no ?? '',
      ceo: contract.client?.ceo ?? '',
      address: contract.client?.address ?? '',
    },
    seller: {
      company_name: contract.seller?.company_name ?? '',
      biz_no: contract.seller?.biz_no ?? '',
      ceo_name: contract.seller?.ceo_name ?? '',
      address: contract.seller?.address ?? '',
      phone: contract.seller?.phone ?? '',
    },
    payment_terms: contract.payment_terms ?? '',
    delivery_terms: contract.delivery_terms ?? '',
    special_terms: contract.special_terms ?? '',
    fixed_notice: '계약 단가는 부가세 별도이며 기간 중 해당 거래처 주문에 적용된다',
    terminated_notice,
    signed_on_text,
    signed_on: contract.signed_on ?? null,
    lines,
    line_count: lines.length,
  };
}
