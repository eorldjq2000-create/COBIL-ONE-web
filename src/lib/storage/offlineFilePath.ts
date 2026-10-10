export const OFFLINE_FILE_PATH_REGEX =
  /^offline_uploads\/[A-Za-z0-9_-]{1,64}\/([A-Za-z0-9_-]{1,128}\/)?[A-Za-z0-9._-]{1,200}$/;

export function parseOfflineFilePath(raw: unknown): { cc: string } | null {
  if (typeof raw !== 'string') return null;
  if (raw.length > 300) return null;
  if (raw.includes('..')) return null;
  if (!OFFLINE_FILE_PATH_REGEX.test(raw)) return null;

  const segments = raw.split('/');
  if (segments[segments.length - 1] === '.') return null;

  const cc = segments[1];
  if (!cc) return null;

  return { cc };
}
