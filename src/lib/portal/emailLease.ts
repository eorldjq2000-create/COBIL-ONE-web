import { PORTAL_INVITE_CONSTANTS } from './portalConstants';

export interface EmailClaimHistoryEntry {
  company_code: string;
  invite_id?: string;
  started_at: number;
  result: 'EXPIRED' | 'REPLACED' | 'BOUND';
}

export interface PortalEmailClaimDoc {
  state: 'RESERVED' | 'PENDING_EMAIL' | 'BOUND';
  company_code: string;
  client_id: string;
  invite_id?: string;
  uid?: string;
  reserved_until?: number;
  lease_until?: number;
  history?: EmailClaimHistoryEntry[];
  updated_at: number;
}

export interface ReserveEmailClaimParams {
  claim: PortalEmailClaimDoc | null | undefined;
  company_code: string;
  client_id: string;
  invite_id: string;
  invite_reserve_count: number;
  nowMs: number;
}

export type ReserveEmailClaimResult =
  | { allowed: true; action: 'RESERVED' | 'NOOP' | 'REPLACED'; newClaim: PortalEmailClaimDoc; newReserveCount: number }
  | { allowed: false; error: 'EMAIL_VERIFY_LIMIT' | 'INVITE_RESERVE_LIMIT' | 'EMAIL_IN_OTHER_PORTAL' | 'EMAIL_BUSY'; retry_after?: number };

export interface TransitionPendingParams {
  claim: PortalEmailClaimDoc;
  company_code: string;
  client_id: string;
  invite_id: string;
  uid: string;
  nowMs: number;
}

export type TransitionPendingResult =
  | { allowed: true; newClaim: PortalEmailClaimDoc }
  | { allowed: false; error: 'EMAIL_IN_OTHER_PORTAL' | 'CLAIM_MISMATCH' };

export interface ConfirmBoundParams {
  claim: PortalEmailClaimDoc;
  company_code: string;
  client_id: string;
  uid: string;
  nowMs: number;
}

export type ConfirmBoundResult =
  | { allowed: true; newClaim: PortalEmailClaimDoc }
  | { allowed: false; error: 'VERIFY_WINDOW_EXPIRED' };

const COMPANY_UNCOMPLETED_WINDOW_MS = 7 * 24 * 3_600_000;
const COMPANY_UNCOMPLETED_LIMIT = 3;
const MAX_HISTORY_LENGTH = 10;

export function isClaimExpired(claim: PortalEmailClaimDoc, nowMs: number): boolean {
  if (claim.state === 'RESERVED') return nowMs >= (claim.reserved_until ?? 0);
  if (claim.state === 'PENDING_EMAIL') return nowMs >= (claim.lease_until ?? 0);
  return false;
}

export function countRecentUncompletedReservations(
  history: EmailClaimHistoryEntry[] | undefined,
  company_code: string,
  nowMs: number
): number {
  if (!history) return 0;
  return history.filter(
    (h) => h.company_code === company_code && h.result !== 'BOUND' && nowMs - h.started_at < COMPANY_UNCOMPLETED_WINDOW_MS
  ).length;
}

function pushHistory(history: EmailClaimHistoryEntry[] | undefined, entry: EmailClaimHistoryEntry) {
  const next = [...(history ?? []), entry];
  if (next.length > MAX_HISTORY_LENGTH) next.splice(0, next.length - MAX_HISTORY_LENGTH);
  return next;
}

export function reserveEmailClaim(params: ReserveEmailClaimParams): ReserveEmailClaimResult {
  const { claim, company_code, client_id, invite_id, invite_reserve_count, nowMs } = params;

  if (countRecentUncompletedReservations(claim?.history, company_code, nowMs) >= COMPANY_UNCOMPLETED_LIMIT) {
    return { allowed: false, error: 'EMAIL_VERIFY_LIMIT' };
  }

  const makeReserved = (h: EmailClaimHistoryEntry[]): PortalEmailClaimDoc => ({
    state: 'RESERVED',
    company_code,
    client_id,
    invite_id,
    reserved_until: nowMs + PORTAL_INVITE_CONSTANTS.emailReserveMs,
    history: h,
    updated_at: nowMs,
  });

  if (!claim || isClaimExpired(claim, nowMs)) {
    if (invite_reserve_count >= PORTAL_INVITE_CONSTANTS.maxReserveAttempts) {
      return { allowed: false, error: 'INVITE_RESERVE_LIMIT' };
    }
    let h = claim?.history ? [...claim.history] : [];
    if (claim && isClaimExpired(claim, nowMs)) {
      h = pushHistory(h, { company_code: claim.company_code, invite_id: claim.invite_id, started_at: claim.updated_at, result: 'EXPIRED' });
    }
    return { allowed: true, action: 'RESERVED', newClaim: makeReserved(h), newReserveCount: invite_reserve_count + 1 };
  }

  if (claim.state === 'RESERVED' && claim.invite_id === invite_id) {
    return { allowed: true, action: 'NOOP', newClaim: claim, newReserveCount: invite_reserve_count };
  }

  if (claim.state === 'BOUND') {
    if (claim.company_code === company_code && claim.client_id === client_id) {
      return { allowed: true, action: 'NOOP', newClaim: claim, newReserveCount: invite_reserve_count };
    }
    return { allowed: false, error: 'EMAIL_IN_OTHER_PORTAL' };
  }

  if (claim.company_code === company_code && claim.client_id === client_id) {
    if (invite_reserve_count >= PORTAL_INVITE_CONSTANTS.maxReserveAttempts) {
      return { allowed: false, error: 'INVITE_RESERVE_LIMIT' };
    }
    const h = pushHistory(claim.history, {
      company_code: claim.company_code,
      invite_id: claim.invite_id,
      started_at: claim.updated_at,
      result: 'REPLACED',
    });
    return { allowed: true, action: 'REPLACED', newClaim: makeReserved(h), newReserveCount: invite_reserve_count + 1 };
  }

  const activeUntil = claim.state === 'RESERVED' ? (claim.reserved_until ?? nowMs) : (claim.lease_until ?? nowMs);
  return { allowed: false, error: 'EMAIL_BUSY', retry_after: Math.max(0, activeUntil - nowMs) };
}

export function transitionToPendingEmail(params: TransitionPendingParams): TransitionPendingResult {
  const { claim, company_code, client_id, invite_id, uid, nowMs } = params;
  if (claim.state === 'BOUND') {
    if (claim.company_code === company_code && claim.client_id === client_id) return { allowed: true, newClaim: claim };
    return { allowed: false, error: 'EMAIL_IN_OTHER_PORTAL' };
  }
  if (claim.state === 'RESERVED' && claim.invite_id === invite_id && !isClaimExpired(claim, nowMs)) {
    const newClaim: PortalEmailClaimDoc = {
      ...claim,
      state: 'PENDING_EMAIL',
      uid,
      lease_until: nowMs + PORTAL_INVITE_CONSTANTS.emailLeaseMs,
      updated_at: nowMs,
    };
    delete newClaim.reserved_until;
    return { allowed: true, newClaim };
  }
  return { allowed: false, error: 'CLAIM_MISMATCH' };
}

export function confirmEmailClaimBound(params: ConfirmBoundParams): ConfirmBoundResult {
  const { claim, company_code, client_id, uid, nowMs } = params;
  if (claim.state === 'BOUND' && claim.company_code === company_code && claim.client_id === client_id && claim.uid === uid) {
    return { allowed: true, newClaim: claim };
  }
  if (claim.state === 'PENDING_EMAIL' && claim.uid === uid && !isClaimExpired(claim, nowMs)) {
    const history = pushHistory(claim.history, {
      company_code: claim.company_code,
      invite_id: claim.invite_id,
      started_at: claim.updated_at,
      result: 'BOUND',
    });
    return {
      allowed: true,
      newClaim: { state: 'BOUND', company_code: claim.company_code, client_id: claim.client_id, uid, history, updated_at: nowMs },
    };
  }
  return { allowed: false, error: 'VERIFY_WINDOW_EXPIRED' };
}
