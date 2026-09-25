export type PostingMode = 'IMMEDIATE' | 'IMPORTANT_ONLY' | 'ALL';
export type EntryOrigin = 'MANUAL' | 'AUTO';
export type EntryStatus = 'POSTED' | 'DRAFT';

export const DEFAULT_POSTING_MODE: PostingMode = 'IMPORTANT_ONLY';

export function isValidPostingMode(value: unknown): value is PostingMode {
  return value === 'IMMEDIATE' || value === 'IMPORTANT_ONLY' || value === 'ALL';
}

export function resolveEntryStatus(
  mode: PostingMode | string | null | undefined,
  origin: EntryOrigin
): EntryStatus {
  const effectiveMode = isValidPostingMode(mode) ? mode : DEFAULT_POSTING_MODE;
  if (effectiveMode === 'IMMEDIATE') {
    return 'POSTED';
  }
  if (effectiveMode === 'ALL') {
    return 'DRAFT';
  }
  // IMPORTANT_ONLY
  return origin === 'MANUAL' ? 'POSTED' : 'DRAFT';
}

export async function getPostingMode(db: any, cc: string): Promise<PostingMode> {
  if (!db || !cc) {
    return DEFAULT_POSTING_MODE;
  }
  try {
    const snap = await db.collection('Companies').doc(cc).collection('config').doc('accounting').get();
    if (!snap || !snap.exists) {
      return DEFAULT_POSTING_MODE;
    }
    const data = snap.data();
    const mode = data?.posting_mode;
    if (isValidPostingMode(mode)) {
      return mode;
    }
    return DEFAULT_POSTING_MODE;
  } catch {
    return DEFAULT_POSTING_MODE;
  }
}
