import { KST_OFFSET_MS } from '@/lib/kst';
import type { InsuranceEvent, InsuranceStatus } from '@/lib/hr/insurance/types';
import type { EventMark, FilingAgency, FilingBatchKind } from './filingBatch.logic';

export const AGENCIES_FOR_KIND: Record<FilingBatchKind, FilingAgency[]> = {
  ACQ: ['COMWEL', 'NPS', 'NHIS'],
  LOSE: ['COMWEL', 'NPS', 'NHIS'],
  WAGE_TOTAL: ['COMWEL'],
  DAILY_WORK: ['COMWEL'],
  WITHHOLDING_STATEMENT: ['NTS'],
};

export const FILING_EDITOR_KOREAN_STRINGS = [
  '이 기관 신고용 묶음에 있음',
  '반송 — 정정 묶음으로',
  '다음 단계에서 주민등록번호 {n}명분을 입력합니다',
  '연도별로 따로 만드세요',
  '실제 사건만 신고합니다. 시험을 위해 입사·퇴사를 만들지 마세요.',
  '신고 기한: 사유 발생 다음 달 15일까지로 안내됩니다',
  '주민등록번호는 파일을 만들 때 입력합니다(코빌원에 저장하지 않음).',
  '주민등록번호 입력 단계는 준비 중입니다',
  '참고용 — 공식 서식 확인 전',
  '공식 서식 확인됨',
  '대상이 없습니다 — [대상 추가]',
  '새로 불러오기',
];

export interface CandidateItem {
  key: string; uid: string; name: string; date?: string; year?: string;
  disabled: boolean; disabledReason?: string; batch_id?: string;
}
export interface SettlementCandidate { uid: string; employee_name: string; state: string; }
export interface FormColumn {
  key: string; header: string; type: string; required?: boolean;
  codeTable?: Record<string, string> | Array<{ code: string; label: string }>; source?: string;
}
export interface FilingForm {
  form_id: string; verified: boolean; supplement_fields: string[];
  columns: FormColumn[]; submit_guide?: string;
}
export interface EditableField {
  key: string; header: string; type: string;
  codeTable?: Record<string, string> | Array<{ code: string; label: string }>;
}
export interface LineEditItem { uid: string; supplement?: Record<string, unknown>; excluded?: boolean; }

export function periodKindOf(kind: FilingBatchKind): 'none' | 'year' | 'month' {
  if (kind === 'ACQ' || kind === 'LOSE') return 'none';
  if (kind === 'WAGE_TOTAL' || kind === 'WITHHOLDING_STATEMENT') return 'year';
  if (kind === 'DAILY_WORK') return 'month';
  return 'none';
}

export function defaultPeriod(kind: FilingBatchKind, todayKst: Date | string = new Date()): string {
  if (kind === 'ACQ' || kind === 'LOSE') return '';
  const [y, m] = typeof todayKst === 'string'
    ? todayKst.split('-').map((v) => parseInt(v, 10))
    : [new Date(todayKst.getTime() + KST_OFFSET_MS).getUTCFullYear(), new Date(todayKst.getTime() + KST_OFFSET_MS).getUTCMonth() + 1];
  if (kind === 'WAGE_TOTAL' || kind === 'WITHHOLDING_STATEMENT') return String(y - 1);
  if (kind === 'DAILY_WORK') return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
  return '';
}

export function yearForForm(kind: FilingBatchKind, period: string): number {
  if (kind === 'ACQ' || kind === 'LOSE') {
    return new Date(Date.now() + KST_OFFSET_MS).getUTCFullYear();
  }
  return parseInt((period || defaultPeriod(kind)).slice(0, 4), 10);
}

export function candidatesFor(
  kind: FilingBatchKind,
  context: {
    events?: InsuranceEvent[];
    statuses?: InsuranceStatus[];
    settlements?: SettlementCandidate[];
    marks?: EventMark[];
    agency?: FilingAgency;
  }
): CandidateItem[] {
  const { events = [], statuses = [], settlements = [], marks = [], agency } = context;

  if (kind === 'ACQ' || kind === 'LOSE') {
    const targetType = kind === 'ACQ' ? 'ACQUIRE' : 'LOSE';
    return events.filter((e) => e.type === targetType || e.type === kind).map((ev) => {
      const mark = marks.find((m) => m.event_id === ev.id && (!agency || m.agency === agency));
      const disabledReason = mark?.state === 'RETURNED' ? '반송 — 정정 묶음으로' : mark ? '이 기관 신고용 묶음에 있음' : undefined;
      const d = ev.event_date || '';
      return {
        key: ev.id, uid: ev.uid, name: ev.employee_name || '', date: d,
        year: d ? d.slice(0, 4) : undefined, disabled: Boolean(mark), disabledReason, batch_id: mark?.batch_id,
      };
    });
  }

  if (kind === 'WAGE_TOTAL' || kind === 'DAILY_WORK') {
    return statuses.map((st) => ({ key: st.uid, uid: st.uid, name: st.employee_name || '', disabled: false }));
  }

  if (kind === 'WITHHOLDING_STATEMENT') {
    return settlements.filter((s) => s.state === 'CONFIRMED').map((s) => ({
      key: s.uid, uid: s.uid, name: s.employee_name || '', disabled: false,
    }));
  }
  return [];
}

export function yearsOfSelection(selected: CandidateItem[]): Set<string> {
  const years = selected.map((s) => s.year || (s.date ? s.date.slice(0, 4) : '')).filter(Boolean);
  return new Set(years);
}

export function canCreate(
  kind: FilingBatchKind,
  selected: CandidateItem[]
): { ok: boolean; reason?: 'NO_TARGETS' | 'TOO_MANY_LINES' | 'MIXED_EVENT_YEAR' } {
  if (selected.length === 0) return { ok: false, reason: 'NO_TARGETS' };
  if (selected.length > 450) return { ok: false, reason: 'TOO_MANY_LINES' };
  if (kind === 'ACQ' || kind === 'LOSE') {
    if (yearsOfSelection(selected).size > 1) return { ok: false, reason: 'MIXED_EVENT_YEAR' };
  }
  return { ok: true };
}

export function buildCreateBody(
  kind: FilingBatchKind,
  agency: FilingAgency,
  period: string | undefined,
  selected: CandidateItem[]
): Record<string, unknown> {
  const body: Record<string, unknown> = { kind, agency };
  if (kind === 'ACQ' || kind === 'LOSE') {
    body.event_ids = selected.map((s) => s.key);
  } else {
    body.uids = selected.map((s) => s.uid);
    if (period) body.period = period;
  }
  return body;
}

export function activeLineCount(lines: Array<{ excluded?: boolean }>): number {
  return lines.filter((l) => !l.excluded).length;
}

export function g2Text(count: number): string {
  if (count <= 0) return '';
  return `다음 단계에서 주민등록번호 ${count}명분을 입력합니다`;
}

export function editableFields(form: FilingForm | null | undefined): EditableField[] {
  if (!form || !Array.isArray(form.supplement_fields) || !Array.isArray(form.columns)) return [];
  const result: EditableField[] = [];
  for (const fieldKey of form.supplement_fields) {
    const col = form.columns.find((c) => c.key === fieldKey);
    if (col) {
      result.push({ key: col.key, header: col.header, type: col.type, codeTable: col.codeTable });
    }
  }
  return result;
}

export function buildPatch(
  version: number,
  edits: LineEditItem[]
): { version: number; lines: LineEditItem[] } {
  if (edits.length > 480) {
    const err = new Error('TOO_MANY_CHANGES');
    (err as unknown as { code: string }).code = 'TOO_MANY_CHANGES';
    throw err;
  }
  return { version, lines: edits };
}

export function newIdemKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function idemKeyFor(
  bodyHash: string,
  prev?: { hash: string; key: string } | null
): string {
  if (prev && prev.hash === bodyHash && prev.key) return prev.key;
  return newIdemKey();
}
