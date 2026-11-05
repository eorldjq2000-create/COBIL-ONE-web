import type { AppUserData } from '@/lib/api-auth';
import type { InternalTicket } from './types';
import { canSeeDoc } from '@/lib/branch/branchScope';

export function isHelpdeskOperator(userData?: AppUserData | Record<string, unknown> | null): boolean {
  if (!userData) return false;
  const role = String(userData.role || '').toLowerCase();
  if (role === 'master' || role === 'admin') return true;
  if (userData.rank === '대표') return true;
  return false;
}

export function canAccessTicket(
  ticket: InternalTicket,
  uid: string,
  userData: AppUserData | Record<string, unknown> | null | undefined,
  switchOn: boolean
): boolean {
  const isOperator = isHelpdeskOperator(userData);
  const isRequester = ticket.requester?.uid === uid;
  const isAssignee = ticket.assignee?.uid === uid;

  if (ticket.category === 'HR') {
    return isOperator || isRequester || isAssignee;
  }

  if (isOperator || isRequester || isAssignee) {
    return true;
  }

  return canSeeDoc(userData as any, switchOn, ticket, uid);
}

export function sanitizeTicketForViewer(
  ticket: InternalTicket,
  uid: string,
  userData?: AppUserData | Record<string, unknown> | null
): InternalTicket {
  if (isHelpdeskOperator(userData) || ticket.assignee?.uid === uid) {
    return ticket;
  }
  return {
    ...ticket,
    comments: (ticket.comments || []).filter((c) => !c.is_internal),
  };
}
