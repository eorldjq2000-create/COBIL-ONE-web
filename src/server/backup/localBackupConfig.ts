import { lstat } from 'node:fs/promises';
import { join, parse, resolve } from 'node:path';
import { z } from 'zod';

export const BACKUP_TARGET_TYPES = ['LOCAL_DIR', 'EXTERNAL_DRIVE', 'NAS', 'GOOGLE_DRIVE'] as const;
export type BackupTargetType = (typeof BACKUP_TARGET_TYPES)[number];

const SCHEDULE_TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DRIVE_FOLDER_ID_RE = /^[a-zA-Z0-9_-]{5,128}$/;
const WINDOWS_ABS_RE = /^[a-zA-Z]:[\\/]/;
const UNC_PATH_RE = /^\\\\[^\\/?*:|"<>]+\\[^\\/?*:|"<>]+/;

const BLOCKED_SYSTEM_PREFIXES = [
  '/etc', '/bin', '/sbin', '/usr', '/proc', '/sys', '/dev', '/boot', '/root', '/var/run',
  'c:/windows', 'c:/program files', 'c:/program files (x86)', 'c:/programdata',
];

export const localBackupSettingsSchema = z.object({
  target_type: z.enum(BACKUP_TARGET_TYPES).default('LOCAL_DIR'),
  directory_path: z.string().trim().min(1).max(500).nullable().optional(),
  google_drive_folder_id: z.string().trim().regex(DRIVE_FOLDER_ID_RE, '올바른 Google Drive 폴더 ID 형식이 아닙니다').nullable().optional(),
  schedule_time: z.string().regex(SCHEDULE_TIME_RE, 'HH:MM 형식이어야 합니다').default('03:00'),
  retention_days: z.number().int().min(1).max(3650).default(30),
  enabled: z.boolean().default(true),
}).strict();

export type LocalBackupSettings = z.infer<typeof localBackupSettingsSchema>;

export const DEFAULT_LOCAL_BACKUP_SETTINGS: LocalBackupSettings = {
  target_type: 'LOCAL_DIR',
  directory_path: null,
  google_drive_folder_id: null,
  schedule_time: '03:00',
  retention_days: 30,
  enabled: false,
};

export function validateBackupDirectoryPath(rawPath: string, targetType: BackupTargetType): string {
  const trimmed = rawPath.trim();
  if (!trimmed || /[\x00-\x1f]/.test(trimmed)) {
    throw new Error('Invalid backup directory path');
  }
  const segments = trimmed.split(/[\\/]+/).filter(Boolean);
  if (segments.some((seg) => seg === '.' || seg === '..')) {
    throw new Error('Backup directory path cannot contain traversal segments');
  }

  const isUnc = trimmed.startsWith('\\\\');
  if (isUnc && targetType !== 'NAS') {
    throw new Error('UNC network paths are only allowed for NAS targets');
  }
  const isPosixAbs = trimmed.startsWith('/') && !trimmed.startsWith('//');
  const isWinAbs = WINDOWS_ABS_RE.test(trimmed);
  if (!isPosixAbs && !isWinAbs && !(isUnc && targetType === 'NAS')) {
    throw new Error('Backup directory path must be an absolute path');
  }
  if (isUnc && !UNC_PATH_RE.test(trimmed)) {
    throw new Error('NAS UNC path must include server and share name');
  }
  if (trimmed === '/' || /^[a-zA-Z]:[\\/]?$/.test(trimmed)) {
    throw new Error('Root filesystem directory cannot be used as a backup target');
  }

  const forwardLower = trimmed.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  for (const blocked of BLOCKED_SYSTEM_PREFIXES) {
    if (forwardLower === blocked || forwardLower.startsWith(`${blocked}/`)) {
      throw new Error('System directory cannot be used as a backup target');
    }
  }
  return trimmed;
}

export function validateLocalBackupSettings(raw: unknown): LocalBackupSettings {
  const parsed = localBackupSettingsSchema.parse(raw);
  if (parsed.target_type === 'GOOGLE_DRIVE') {
    if (parsed.enabled && !parsed.google_drive_folder_id) {
      throw new Error('Google Drive target requires a folder ID');
    }
    return { ...parsed, directory_path: null };
  }

  if (!parsed.directory_path) {
    if (parsed.enabled) {
      throw new Error('Directory path is required for local, external drive, or NAS backup target');
    }
    return parsed;
  }

  const validatedPath = validateBackupDirectoryPath(parsed.directory_path, parsed.target_type);
  return { ...parsed, directory_path: validatedPath, google_drive_folder_id: null };
}

export async function assertSafeBackupDirectory(dirPath: string): Promise<string> {
  const trimmed = dirPath.trim();
  if (trimmed.startsWith('\\\\')) {
    return trimmed;
  }
  const abs = resolve(trimmed);
  const { root } = parse(abs);
  const relParts = abs.slice(root.length).split(/[\\/]+/).filter(Boolean);
  let cursor = root;
  for (let i = 0; i < relParts.length; i++) {
    cursor = join(cursor, relParts[i]);
    try {
      const st = await lstat(cursor);
      if (st.isSymbolicLink()) {
        throw new Error('Backup directory path cannot traverse a symlink');
      }
      if (i === relParts.length - 1 && !st.isDirectory()) {
        throw new Error('Backup target path must be a directory');
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        break;
      }
      throw error;
    }
  }
  return abs;
}

export async function verifyBackupTargetSafety(raw: unknown): Promise<LocalBackupSettings> {
  const validated = validateLocalBackupSettings(raw);
  if (validated.target_type !== 'GOOGLE_DRIVE' && validated.directory_path) {
    await assertSafeBackupDirectory(validated.directory_path);
  }
  return validated;
}
