const HQ_NAMES = new Set(['hq', '본사', 'headquarters', 'headquarter']);

/**
 * Checks if a branch value represents the company headquarters.
 * 'HQ', '본사', 'hq', 'Headquarters' (case-insensitive, trimmed) -> true.
 * Empty string, whitespace-only, null, undefined -> false.
 */
export function isHqBranch(value?: string | null): boolean {
  if (!value || typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  return HQ_NAMES.has(trimmed.toLowerCase());
}

/**
 * Checks if two branch representations are considered the same branch.
 * If both are headquarters -> true.
 * If only one is headquarters -> false.
 * Otherwise, compares normalized (trimmed, case-insensitive) non-empty strings.
 */
export function sameBranch(a?: string | null, b?: string | null): boolean {
  if (isHqBranch(a) && isHqBranch(b)) return true;
  if (isHqBranch(a) || isHqBranch(b)) return false;

  const normA = typeof a === 'string' ? a.trim() : '';
  const normB = typeof b === 'string' ? b.trim() : '';
  if (!normA || !normB) return false;

  return normA === normB || normA.toLowerCase() === normB.toLowerCase();
}
