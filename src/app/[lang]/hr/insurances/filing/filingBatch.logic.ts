import { toKstDateString } from '@/lib/kst';

export const FILING_BATCH_KINDS = {
  ACQ: '취득',
  LOSE: '상실',
  WAGE_TOTAL: '보수총액',
  DAILY_WORK: '근로내용확인(일용)',
  WITHHOLDING_STATEMENT: '근로소득 지급명세서',
} as const;

export const FILING_AGENCIES = {
  COMWEL: '근로복지공단',
  NPS: '국민연금',
  NHIS: '건강보험',
  NTS: '국세청',
} as const;

export const FILING_BATCH_STATUSES = {
  DRAFT: '작성중',
  GENERATED: '파일 만듦',
  FILED: '신고 완료',
  DISCARDED: '폐기',
} as const;

export const CHIP_STATES = {
  OPEN: '진행 중',
  FILED: '신고 완료',
  RETURNED: '반송',
} as const;

export type FilingBatchKind = keyof typeof FILING_BATCH_KINDS;
export type FilingAgency = keyof typeof FILING_AGENCIES;
export type FilingBatchStatus = keyof typeof FILING_BATCH_STATUSES;
export type FilingBatchFilter = 'IN_PROGRESS' | 'FILED' | 'DISCARDED';
export type EventMarkState = keyof typeof CHIP_STATES;
export type ChipAgency = 'COMWEL' | 'NPS' | 'NHIS';

export interface FilingBatchItem {
  id: string;
  kind: FilingBatchKind | string;
  agency: FilingAgency | string;
  period?: string | null;
  row_count: number;
  error_count: number;
  warning_count?: number;
  status: FilingBatchStatus;
  form_id?: string;
  form_verified_at_create?: boolean;
  agency_result?: string | null;
  created_at: string;
  lines?: unknown[];
  [key: string]: unknown;
}

export interface EventMark {
  event_id: string;
  agency: FilingAgency;
  state: EventMarkState;
  batch_id?: string;
}

export interface EventChip {
  agency: ChipAgency;
  state: EventMarkState | null;
  batch_id?: string;
}

export function batchDisplayNo(batch: { id: string; created_at: string }): string {
  const datePart = toKstDateString(new Date(batch.created_at)).replace(/-/g, '');
  const idPart = (batch.id || '').slice(0, 4).toUpperCase();
  return `F-${datePart}-${idPart}`;
}

export function summarizeInProgress(items: FilingBatchItem[]): { draft: number; generated: number } {
  let draft = 0;
  let generated = 0;
  for (const item of items) {
    if (item.status === 'DRAFT') draft++;
    else if (item.status === 'GENERATED') generated++;
  }
  return { draft, generated };
}

export function filterBatches(
  items: FilingBatchItem[],
  filter: FilingBatchFilter
): FilingBatchItem[] {
  const filtered = items.filter((item) => {
    if (filter === 'IN_PROGRESS') return item.status === 'DRAFT' || item.status === 'GENERATED';
    if (filter === 'FILED') return item.status === 'FILED';
    if (filter === 'DISCARDED') return item.status === 'DISCARDED';
    return false;
  });
  return filtered.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
}

const AGENCIES: ChipAgency[] = ['COMWEL', 'NPS', 'NHIS'];
const STATE_PRIORITY: Record<EventMarkState, number> = {
  RETURNED: 3,
  OPEN: 2,
  FILED: 1,
};

export function chipsForEvent(eventId: string, marks: EventMark[]): EventChip[] {
  const eventMarks = marks.filter((m) => m.event_id === eventId);
  return AGENCIES.map((agency) => {
    const agencyMarks = eventMarks.filter((m) => m.agency === agency);
    if (agencyMarks.length === 0) {
      return { agency, state: null };
    }
    agencyMarks.sort((a, b) => (STATE_PRIORITY[b.state] ?? 0) - (STATE_PRIORITY[a.state] ?? 0));
    const best = agencyMarks[0];
    return {
      agency,
      state: best.state,
      batch_id: best.batch_id,
    };
  });
}

export function chunkIds<T>(ids: T[], size = 100): T[][] {
  if (size <= 0) return [ids];
  const chunks: T[][] = [];
  for (let i = 0; i < ids.length; i += size) {
    chunks.push(ids.slice(i, i + size));
  }
  return chunks;
}
