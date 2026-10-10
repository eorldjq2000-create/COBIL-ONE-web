import { hasPermission } from '@/utils/permissions/clientPermissions';
import { canManageContractsUi } from '@/components/settings/parcel/carrierContract.logic';

export type IssueState =
  | 'PENDING'
  | 'ISSUED'
  | 'FAILED'
  | 'UNKNOWN'
  | 'CANCEL_PENDING'
  | 'CANCELED'
  | 'ORPHAN'
  | 'ORPHAN_ACKED';

export interface IssueItem {
  issue_id: string;
  state: IssueState;
  carrier_code: string;
  tracking_number: string | null;
  issue_env: string;
  parcel: any;
  recipient: any;
  error_code: string | null;
  created_at: number;
  finalized_at?: number | null;
  canceled_at?: number | null;
  manual_required: boolean;
}

export interface ViewerFlags {
  isMasterAdmin: boolean;
  canWarehouse: boolean;
  canManageContract: boolean;
}

export function viewerFlags(appUser: unknown): ViewerFlags {
  const user = appUser as { role?: string } | null | undefined;
  const role = user?.role;
  const isMasterAdmin = role === 'master' || role === 'admin';
  const canWarehouse = isMasterAdmin || (role !== 'viewer' && hasPermission(appUser as any, 'canManageWarehouse'));
  const canManageContract = canManageContractsUi(appUser);
  return { isMasterAdmin, canWarehouse, canManageContract };
}

export function unresolvedKinds(issues: IssueItem[]): ('ORPHAN' | 'CANCEL_CHECKING' | 'CHECKING')[] {
  let hasOrphan = false;
  let hasCancelChecking = false;
  let hasChecking = false;

  for (const item of issues) {
    if (item.state === 'ORPHAN') {
      hasOrphan = true;
    } else if (item.state === 'CANCEL_PENDING') {
      hasCancelChecking = true;
    } else if (item.state === 'PENDING' || item.state === 'UNKNOWN') {
      hasChecking = true;
    }
  }

  const result: ('ORPHAN' | 'CANCEL_CHECKING' | 'CHECKING')[] = [];
  if (hasOrphan) result.push('ORPHAN');
  if (hasCancelChecking) result.push('CANCEL_CHECKING');
  if (hasChecking) result.push('CHECKING');
  return result;
}

export function issueRowActions(
  issue: IssueItem,
  f: ViewerFlags
): ('resolve' | 'cancel' | 'refresh' | 'label' | 'markFailed' | 'ackOrphan')[] {
  if (!f.canWarehouse) {
    return [];
  }

  switch (issue.state) {
    case 'PENDING':
      return ['resolve'];
    case 'UNKNOWN': {
      const actions: ('resolve' | 'markFailed')[] = ['resolve'];
      if (f.isMasterAdmin && issue.manual_required) {
        actions.push('markFailed');
      }
      return actions;
    }
    case 'ISSUED':
      return ['cancel', 'refresh', 'label'];
    case 'CANCEL_PENDING':
      return ['resolve'];
    case 'ORPHAN':
      return f.isMasterAdmin ? ['ackOrphan'] : [];
    default:
      return [];
  }
}

export function issueStateLabel(issue: { state: IssueState }, t: (k: string) => string): string {
  switch (issue.state) {
    case 'PENDING':
      return t('발행 중');
    case 'ISSUED':
      return t('발행됨');
    case 'FAILED':
      return t('발행 실패');
    case 'UNKNOWN':
      return t('결과 확인 중');
    case 'CANCEL_PENDING':
      return t('취소 확인 중');
    case 'CANCELED':
      return t('취소됨');
    case 'ORPHAN':
      return t('업체 송장 정리 필요');
    case 'ORPHAN_ACKED':
      return t('확인 종결');
    default:
      return '';
  }
}

export function envBadge(issue_env: string | null | undefined, t: (k: string) => string): string | null {
  if (issue_env === 'live') {
    return null;
  }
  return t('시험');
}

export interface SummarizeResult {
  kind: 'DONE' | 'IN_PROGRESS' | 'ERROR';
  results: {
    n: number;
    issue_id: string;
    state: string;
    tracking_number: string | null;
    error_code: string | null;
  }[];
  code: string | null;
}

export function summarizeIssueResponse(status: number, body: any): SummarizeResult {
  if (status === 200 && Array.isArray(body?.results)) {
    const results = body.results.map((r: any) => {
      const parts = String(r?.issue_id || '').split('_');
      const lastPart = parts[parts.length - 1];
      const parsedN = Number(lastPart);
      const n = Number.isNaN(parsedN) ? 0 : parsedN;
      return {
        n,
        issue_id: String(r?.issue_id || ''),
        state: String(r?.state || ''),
        tracking_number: r?.tracking_number !== undefined && r?.tracking_number !== null ? String(r.tracking_number) : null,
        error_code: r?.error_code !== undefined && r?.error_code !== null ? String(r.error_code) : null,
      };
    });
    return { kind: 'DONE', results, code: null };
  }

  if (status === 202) {
    return { kind: 'IN_PROGRESS', results: [], code: null };
  }

  const code = typeof body?.code === 'string' ? body.code : null;
  return { kind: 'ERROR', results: [], code };
}

export function keyAfterResponse(status: number | null): 'KEEP' | 'ROTATE' {
  if (status === null || status === 202 || status >= 500) {
    return 'KEEP';
  }
  return 'ROTATE';
}

function priorityOfState(state: IssueState): number {
  if (state === 'PENDING' || state === 'UNKNOWN' || state === 'CANCEL_PENDING' || state === 'ORPHAN') {
    return 1;
  }
  if (state === 'ISSUED') {
    return 2;
  }
  if (state === 'FAILED') {
    return 3;
  }
  return 4; // CANCELED, ORPHAN_ACKED
}

export function pageOfIssues(issues: IssueItem[]): IssueItem[] {
  return [...issues].sort((a, b) => priorityOfState(a.state) - priorityOfState(b.state));
}
