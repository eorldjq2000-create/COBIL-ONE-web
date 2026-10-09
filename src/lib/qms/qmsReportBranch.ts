import { normalizeBranchValue } from '@/lib/branch/branchScope';

export interface FilterReportDocsResult<T> {
  kept: T[];
  unrecorded: number;
}

export function filterReportDocs<T>(
  docs: T[],
  scope: 'ALL' | string[]
): FilterReportDocsResult<T> {
  if (!Array.isArray(docs)) {
    return { kept: [], unrecorded: 0 };
  }
  if (scope === 'ALL') {
    return { kept: [...docs], unrecorded: 0 };
  }
  if (!Array.isArray(scope)) {
    return { kept: [], unrecorded: 0 };
  }

  const allowedSet = new Set(scope);
  const kept: T[] = [];
  let unrecorded = 0;

  for (const doc of docs) {
    const val = normalizeBranchValue((doc as { branch_uid?: unknown })?.branch_uid);
    if (val === null) {
      unrecorded++;
    } else if (allowedSet.has(val)) {
      kept.push(doc);
    }
  }

  return { kept, unrecorded };
}
