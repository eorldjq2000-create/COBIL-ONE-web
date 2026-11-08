import { contractDisplayState, type ContractTargetSummary } from '@/lib/sales/contracts/contractDisplay';

export interface SalesContractRow {
  id: string;
  document_no: string;
  party_id: string;
  quotation_id?: string | null;
  starts_on: string;
  ends_on?: string | null;
  status: string;
  row_version?: number;
}

export interface ContractListItem {
  id: string;
  contract_no: string;
  client: { name: string };
  valid_from: string;
  valid_to: string;
  status: string;
  signed_on: string | null;
  line_count?: number;
  quotation_no?: string;
  display_state: string;
  days_left: number;
  [k: string]: unknown;
}

export type ContractTab = 'all' | 'ACTIVE_RUNNING' | 'EXPIRING' | 'EXPIRED' | 'TERMINATED';

export interface FilterOptions {
  tab: ContractTab | string;
  query?: string;
  unsignedOnly?: boolean;
}

export interface TabCounts {
  all: number;
  ACTIVE_RUNNING: number;
  EXPIRING: number;
  EXPIRED: number;
  TERMINATED: number;
}

export function filterContracts(list: ContractListItem[], options: FilterOptions): ContractListItem[] {
  const { tab = 'all', query = '', unsignedOnly = false } = options;
  const normQuery = query.replace(/\s+/g, '').toLowerCase();

  return list.filter(item => {
    // 1. Tab filter (ACTIVE_RUNNING includes SCHEDULED per wireframe "적용 중")
    if (tab === 'ACTIVE_RUNNING') {
      if (item.display_state !== 'ACTIVE_RUNNING' && item.display_state !== 'SCHEDULED') return false;
    } else if (tab === 'EXPIRING') {
      if (item.display_state !== 'EXPIRING') return false;
    } else if (tab === 'EXPIRED') {
      if (item.display_state !== 'EXPIRED') return false;
    } else if (tab === 'TERMINATED') {
      if (item.display_state !== 'TERMINATED') return false;
    }

    // 2. Unsigned only filter
    if (unsignedOnly && Boolean(item.signed_on)) {
      return false;
    }

    // 3. Query filter (client name whitespace-stripped case-insensitive)
    if (normQuery.length > 0) {
      const clientName = (item.client?.name ?? '').replace(/\s+/g, '').toLowerCase();
      if (!clientName.includes(normQuery)) return false;
    }

    return true;
  });
}

export function tabCounts(list: ContractListItem[]): TabCounts {
  const counts: TabCounts = {
    all: list.length,
    ACTIVE_RUNNING: 0,
    EXPIRING: 0,
    EXPIRED: 0,
    TERMINATED: 0,
  };

  for (const item of list) {
    if (item.display_state === 'ACTIVE_RUNNING' || item.display_state === 'SCHEDULED') {
      counts.ACTIVE_RUNNING++;
    } else if (item.display_state === 'EXPIRING') {
      counts.EXPIRING++;
    } else if (item.display_state === 'EXPIRED') {
      counts.EXPIRED++;
    } else if (item.display_state === 'TERMINATED') {
      counts.TERMINATED++;
    }
  }

  return counts;
}

export function signedDateBounds(todayKst: string): { max: string } {
  return { max: todayKst };
}

export function terminateDateBounds(
  contract: { valid_to: string; status?: string },
  todayKst: string
): { min: string; max: string; canTerminate: boolean } {
  const [y, m, d] = contract.valid_to.split('-').map(Number);
  const prevDate = new Date(Date.UTC(y, m - 1, d - 1));
  const py = prevDate.getUTCFullYear();
  const pm = String(prevDate.getUTCMonth() + 1).padStart(2, '0');
  const pd = String(prevDate.getUTCDate()).padStart(2, '0');
  const max = `${py}-${pm}-${pd}`;
  const min = todayKst;

  const canTerminate = min <= max;
  return { min, max, canTerminate };
}

export function canTerminate(
  contract: { status: string; valid_to?: string; valid_from?: string; display_state?: string },
  todayKst?: string
): boolean {
  if (contract.status !== 'ACTIVE') return false;

  let displayState = contract.display_state;
  if (!displayState && contract.valid_from && contract.valid_to && todayKst) {
    displayState = contractDisplayState(contract as ContractTargetSummary, todayKst).state;
  }

  const allowed = ['SCHEDULED', 'ACTIVE_RUNNING', 'EXPIRING'];
  if (displayState && !allowed.includes(displayState)) {
    return false;
  }

  if (contract.valid_to && todayKst) {
    const bounds = terminateDateBounds({ valid_to: contract.valid_to }, todayKst);
    if (!bounds.canTerminate) return false;
  }

  return true;
}

export function priceStatusLabelKey(status: string): string {
  return status === 'OK'
    ? 'contract.screen.price_status.OK'
    : 'contract.screen.price_status.MISSING';
}

export function terminateResultKey(action: string): string {
  switch (action) {
    case 'SHORTEN':
      return 'contract.screen.action.SHORTEN';
    case 'DELETE':
      return 'contract.screen.action.DELETE';
    case 'MISSING':
      return 'contract.screen.action.MISSING';
    case 'ALREADY_ENDED':
      return 'contract.screen.action.ALREADY_ENDED';
    default:
      return 'contract.screen.action.UNKNOWN';
  }
}

export function pdfFileName(contract: { contract_no?: string; client?: { name?: string } }): string {
  const cNo = contract.contract_no ?? '';
  const cName = contract.client?.name ?? '';
  const raw = `단가계약서_${cNo}_${cName}`;
  return raw.replace(/[\\/:*?"<>|]/g, '').trim();
}

export function formatTemplate(template: string, vars: Record<string, string | number>): string {
  let result = template;
  for (const [key, value] of Object.entries(vars)) {
    result = result.replace(new RegExp(`\\{${key}\\}`, 'g'), String(value));
  }
  return result;
}

