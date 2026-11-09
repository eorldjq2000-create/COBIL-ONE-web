import type { ImportTarget } from './types';
import { partyTarget } from './party';
import { itemTarget } from './item';
import { journalEntryTarget } from './journal-entry';

const targetRegistry: Record<string, ImportTarget> = {
  party: partyTarget,
  item: itemTarget,
  journal_entry: journalEntryTarget,
};

export function getTarget(type: string): ImportTarget {
  const target = targetRegistry[type];
  if (!target) {
    throw new Error(`지원하지 않는 가져오기 대상 유형입니다: ${type}`);
  }
  return target;
}
