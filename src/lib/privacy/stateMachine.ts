import { PrivacyHistoryItem, PrivacyRequestStatus } from './types';

export const ALLOWED_TRANSITIONS: Record<
  PrivacyRequestStatus,
  readonly PrivacyRequestStatus[]
> = {
  RECEIVED: ['FORWARDED', 'IN_PROGRESS', 'REJECTED'],
  FORWARDED: ['IN_PROGRESS', 'DONE', 'COMPLETED', 'REJECTED'],
  IN_PROGRESS: ['DONE', 'COMPLETED', 'REJECTED'],
  DONE: [],
  COMPLETED: [],
  REJECTED: [],
} as const;

export function canTransition(
  current: PrivacyRequestStatus,
  next: PrivacyRequestStatus
): boolean {
  const allowed = ALLOWED_TRANSITIONS[current];
  return allowed ? allowed.includes(next) : false;
}

export function validateHistoryAppendOnly(
  existingHistory: readonly PrivacyHistoryItem[],
  newHistory: readonly PrivacyHistoryItem[]
): { valid: boolean; reason?: string } {
  if (!Array.isArray(newHistory)) {
    return { valid: false, reason: 'NEW_HISTORY_NOT_ARRAY' };
  }
  if (newHistory.length < existingHistory.length) {
    return { valid: false, reason: 'HISTORY_SHRUNK' };
  }
  for (let i = 0; i < existingHistory.length; i++) {
    const oldItem = existingHistory[i];
    const newItem = newHistory[i];
    if (!newItem) {
      return { valid: false, reason: 'PAST_HISTORY_MISSING' };
    }
    if (
      oldItem.at !== newItem.at ||
      oldItem.by !== newItem.by ||
      oldItem.action !== newItem.action ||
      (oldItem.note || '') !== (newItem.note || '')
    ) {
      return { valid: false, reason: 'PAST_HISTORY_MUTATED' };
    }
  }
  return { valid: true };
}
