export type TrackingProvider = 'taekbae' | 'sweettracker';

export function resolveTrackingProvider(globalApis: unknown): TrackingProvider | null {
  if (!globalApis || typeof globalApis !== 'object' || Array.isArray(globalApis)) {
    return null;
  }
  const doc = globalApis as Record<string, unknown>;
  if (doc.tracking_enabled !== true) {
    return null;
  }
  if (doc.tracking_provider === 'sweettracker') {
    const sweetKey =
      typeof doc.sweettracker_api_key === 'string' ? doc.sweettracker_api_key.trim() : '';
    if (sweetKey.length === 0) {
      return null;
    }
    return 'sweettracker';
  }
  const rawKey =
    typeof doc.tracking_api_key === 'string'
      ? doc.tracking_api_key
      : typeof doc.apiKey === 'string'
      ? doc.apiKey
      : '';
  if (rawKey.trim().length === 0) {
    return null;
  }
  return 'taekbae';
}

export function isApprovedActiveContract(doc: unknown): boolean {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    return false;
  }
  const d = doc as Record<string, unknown>;
  return d.active === true && d.approval === 'APPROVED';
}

export function countApprovedContracts(docs: unknown[]): number {
  if (!Array.isArray(docs)) {
    return 0;
  }
  return docs.filter(isApprovedActiveContract).length;
}
