import { parseOfflineFilePath } from './offlineFilePath';

export type OfflineFileFetcher = (url: string) => Promise<Response>;

export async function resolveOfflineFileUrl(
  value: unknown,
  fetcher: OfflineFileFetcher
): Promise<string | null> {
  if (typeof value !== 'string' || value === '') {
    return null;
  }

  if (value.startsWith('offline_uploads/')) {
    const parsed = parseOfflineFilePath(value);
    if (!parsed) {
      return null;
    }
    const res = await fetcher('/api/storage/offline-file?path=' + encodeURIComponent(value));
    if (!res.ok) {
      return null;
    }
    const data = (await res.json()) as any;
    if (data && typeof data === 'object' && typeof data.url === 'string') {
      return data.url;
    }
    return null;
  }

  if (value.startsWith('https://firebasestorage.googleapis.com/')) {
    return value;
  }

  return null;
}
