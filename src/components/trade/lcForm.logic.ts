import { z } from 'zod';
import { parseYmd } from '@/lib/trade/ucpDates';

// 서버 src/lib/trade/lcInput.ts 와 같은 규칙. 서버가 최종 판정하고 화면은 미리 막는 용도다.
export type LcFormValues = {
  lc_number: string; issuing_bank: string; applicant: string; beneficiary: string;
  port_of_loading: string; port_of_discharge: string; latest_shipment_date: string; expiry_date: string;
  presentation_days: string; max_weight_kg: string; amount: string; currency: string;
  tolerance_pct: string; partial_shipment: '' | 'ALLOWED' | 'PROHIBITED'; bank_holidays: string; memo: string;
};
export type LcField = keyof LcFormValues;

export type LcBody = {
  lc_number: string; issuing_bank: string; applicant: string; beneficiary: string;
  port_of_loading: string; port_of_discharge: string; latest_shipment_date: string; expiry_date: string;
  presentation_days: number; max_weight_kg: number | null; amount: string; currency: string;
  tolerance_pct: number; partial_shipment: 'ALLOWED' | 'PROHIBITED' | null; bank_holidays: string[]; memo: string;
};

export type LcRow = Omit<LcBody, 'port_of_loading' | 'port_of_discharge'> & {
  id: string; rev: number;
  port_of_loading: { name: string; locode: string | null };
  port_of_discharge: { name: string; locode: string | null };
};

const LC_NUMBER = /^[A-Z0-9][A-Z0-9/._-]{0,34}$/;
const UNSAFE = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F<>]/;
const AMOUNT = /^(0|[1-9][0-9]{0,14})(\.[0-9]{1,2})?$/;

const text = z.string().trim().min(1).max(100).refine(s => !UNSAFE.test(s));
const ymd = z.string().refine(s => parseYmd(s) !== null);
const orDefault = (d: string) => z.string().trim().transform(s => (s === '' ? d : s));

export const LcFormSchema = z.object({
  lc_number: z.string().trim().transform(s => s.toUpperCase()).refine(s => LC_NUMBER.test(s)),
  issuing_bank: text, applicant: text, beneficiary: text,
  port_of_loading: text, port_of_discharge: text,
  latest_shipment_date: ymd, expiry_date: ymd,
  presentation_days: orDefault('21').refine(s => /^\d+$/.test(s)).transform(Number).refine(n => n >= 1 && n <= 60),
  max_weight_kg: z.string().trim().transform((s, ctx) => {
    if (s === '') return null;
    const n = Number(s);
    if (!Number.isFinite(n) || n <= 0 || n > 1_000_000_000) { ctx.addIssue({ code: 'custom' }); return z.NEVER; }
    return n;
  }),
  amount: z.string().trim().transform(s => s.replace(/,/g, '')).refine(s => AMOUNT.test(s) && Number(s) > 0),
  currency: z.string().trim().regex(/^[A-Za-z]{3}$/).transform(s => s.toUpperCase()),
  tolerance_pct: orDefault('0').refine(s => /^\d+(\.\d{1,2})?$/.test(s)).transform(Number).refine(n => n <= 10),
  partial_shipment: z.enum(['', 'ALLOWED', 'PROHIBITED']).transform(v => (v === '' ? null : v)),
  bank_holidays: z.string().transform(s => s.split(/[\s,]+/).filter(Boolean))
    .refine(list => list.length <= 60 && list.every(d => parseYmd(d) !== null))
    .transform(list => Array.from(new Set(list)).sort()),
  memo: z.string().max(500).refine(s => !UNSAFE.test(s)),
}).refine(v => v.latest_shipment_date <= v.expiry_date, { path: ['latest_shipment_date'] });

export const LC_FIELDS: LcField[] = [
  'lc_number', 'issuing_bank', 'applicant', 'beneficiary', 'port_of_loading', 'port_of_discharge',
  'latest_shipment_date', 'expiry_date', 'presentation_days', 'max_weight_kg', 'amount', 'currency',
  'tolerance_pct', 'partial_shipment', 'bank_holidays', 'memo',
];

export function emptyLcForm(): LcFormValues {
  return {
    lc_number: '', issuing_bank: '', applicant: '', beneficiary: '', port_of_loading: '', port_of_discharge: '',
    latest_shipment_date: '', expiry_date: '', presentation_days: '21', max_weight_kg: '', amount: '',
    currency: 'USD', tolerance_pct: '0', partial_shipment: '', bank_holidays: '', memo: '',
  };
}

export function rowToForm(row: LcRow): LcFormValues {
  return {
    lc_number: row.lc_number, issuing_bank: row.issuing_bank, applicant: row.applicant, beneficiary: row.beneficiary,
    port_of_loading: row.port_of_loading.name, port_of_discharge: row.port_of_discharge.name,
    latest_shipment_date: row.latest_shipment_date, expiry_date: row.expiry_date,
    presentation_days: String(row.presentation_days), max_weight_kg: row.max_weight_kg === null ? '' : String(row.max_weight_kg),
    amount: row.amount, currency: row.currency, tolerance_pct: String(row.tolerance_pct),
    partial_shipment: row.partial_shipment ?? '', bank_holidays: row.bank_holidays.join(', '), memo: row.memo,
  };
}

export type LcValidation = { ok: true; body: LcBody } | { ok: false; errors: Partial<Record<LcField, true>> };

export function validateLcForm(values: LcFormValues): LcValidation {
  const res = LcFormSchema.safeParse(values);
  if (res.success) return { ok: true, body: res.data };
  const errors: Partial<Record<LcField, true>> = {};
  for (const issue of res.error.issues) {
    const f = issue.path[0];
    if (typeof f === 'string' && (LC_FIELDS as string[]).includes(f)) errors[f as LcField] = true;
  }
  return { ok: false, errors };
}

const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((v, i) => v === b[i]);

// 수정은 바뀐 칸만 보낸다. 번호(lc_number)는 서버가 수정을 거부하므로 빼고, rev 로 잠근다.
export function buildLcPatch(row: LcRow, body: LcBody): Record<string, unknown> | null {
  const patch: Record<string, unknown> = {};
  const before: Record<string, unknown> = {
    ...row, port_of_loading: row.port_of_loading.name, port_of_discharge: row.port_of_discharge.name,
  };
  for (const f of LC_FIELDS) {
    if (f === 'lc_number') continue;
    const next = body[f];
    const prev = before[f];
    const changed = Array.isArray(next) ? !sameList(next, Array.isArray(prev) ? (prev as string[]) : []) : next !== prev;
    if (changed) patch[f] = next;
  }
  return Object.keys(patch).length === 0 ? null : { rev: row.rev, ...patch };
}

export function lcFieldLabel(field: string, t: (k: string) => string): string {
  switch (field) {
    case 'lc_number': return t('신용장 번호');
    case 'issuing_bank': return t('개설 은행');
    case 'applicant': return t('개설 의뢰인');
    case 'beneficiary': return t('수익자');
    case 'port_of_loading': return t('선적항');
    case 'port_of_discharge': return t('도착항');
    case 'latest_shipment_date': return t('선적 기한');
    case 'expiry_date': return t('유효 기한');
    case 'presentation_days': return t('서류 제시 기간(일)');
    case 'max_weight_kg': return t('최대 중량(kg)');
    case 'amount': return t('금액');
    case 'currency': return t('통화');
    case 'tolerance_pct': return t('과부족 허용(%)');
    case 'partial_shipment': return t('분할 선적');
    case 'bank_holidays': return t('은행 휴일');
    case 'memo': return t('메모');
    default: return t('입력값');
  }
}

export function lcFieldHint(field: LcField, t: (k: string) => string): string {
  switch (field) {
    case 'lc_number': return t('영문 대문자·숫자와 / . _ - 만, 35자까지');
    case 'latest_shipment_date': case 'expiry_date': return t('선적 기한은 유효 기한보다 늦을 수 없습니다');
    case 'presentation_days': return t('1~60일, 비우면 21일');
    case 'amount': return t('0보다 큰 금액, 소수 둘째 자리까지');
    case 'currency': return t('영문 3자리 (예: USD)');
    case 'tolerance_pct': return t('0~10, 소수 둘째 자리까지');
    case 'bank_holidays': return t('YYYY-MM-DD 를 쉼표나 줄바꿈으로 구분, 60개까지');
    case 'port_of_loading': case 'port_of_discharge': return t('항구 이름 (예: BUSAN)');
    case 'max_weight_kg': case 'partial_shipment': return t('비우면 확인하지 않습니다');
    case 'memo': return t('500자까지');
    default: return t('1~100자, < > 는 쓸 수 없습니다');
  }
}
