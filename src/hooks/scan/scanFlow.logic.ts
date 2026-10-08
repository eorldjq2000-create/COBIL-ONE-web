import type { ScanResolveItem, ScanResolveStatus } from '@/lib/barcode/resolveScan';

export type ScanAction = 'select' | 'pick' | 'register' | 'reject';

export interface DebounceState {
  lastCode: string | null;
  lastScanTime: number;
}

export const SCAN_DEBOUNCE_MS = 1500;

export function mapScanResultToAction(result?: { status?: ScanResolveStatus } | null): ScanAction {
  if (!result || !result.status) return 'reject';
  switch (result.status) {
    case 'FOUND':
      return 'pick';
    case 'AMBIGUOUS':
      return 'select';
    case 'NOT_FOUND':
      return 'register';
    case 'INVALID':
    default:
      return 'reject';
  }
}

export function shouldIgnoreDuplicateScan(
  code: string,
  lastState: DebounceState,
  now: number = Date.now(),
  debounceMs: number = SCAN_DEBOUNCE_MS
): boolean {
  if (!code) return false;
  return lastState.lastCode === code && now - lastState.lastScanTime < debounceMs;
}

export function updateDebounceState(
  code: string,
  now: number = Date.now()
): DebounceState {
  return {
    lastCode: code,
    lastScanTime: now,
  };
}

export function sortAmbiguousItems(
  items: ScanResolveItem[],
  requestedListId?: string
): ScanResolveItem[] {
  if (!requestedListId || !Array.isArray(items) || items.length <= 1) {
    return Array.isArray(items) ? [...items] : [];
  }
  return [...items].sort((a, b) => {
    const aMatch = a.listId === requestedListId ? 1 : 0;
    const bMatch = b.listId === requestedListId ? 1 : 0;
    if (aMatch !== bMatch) {
      return bMatch - aMatch;
    }
    return 0;
  });
}
