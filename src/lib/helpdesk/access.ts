import type { AppUserData } from '@/lib/api-auth';
import type { InternalTicket } from './types';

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
  userData?: AppUserData | Record<string, unknown> | null
): boolean {
  if (isHelpdeskOperator(userData)) return true;
  if (ticket.requester?.uid === uid || ticket.assignee?.uid === uid) return true;
  const userBranch = typeof userData?.branch_uid === 'string' && userData.branch_uid.trim()
    ? userData.branch_uid.trim()
    : undefined;
  if (userBranch && ticket.branch_uid && ticket.branch_uid !== userBranch) {
    return false;
  }
  return true;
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

