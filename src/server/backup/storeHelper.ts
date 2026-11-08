import type { BackupStore } from './backupStore';
import { LocalBackupStore } from './localBackupStore';
import { R2BackupStore } from './r2BackupStore';

export function resolveStore(customDir?: string, retention = false): BackupStore {
  if (customDir) {
    return new LocalBackupStore(customDir);
  }
  const required = (name: string) => {
    const value = process.env[name]?.trim();
    if (!value) throw new Error(`Missing backup configuration: ${name}`);
    return value;
  };
  const bucket = required('BACKUP_R2_BUCKET');
  const accessKeyId = required(retention ? 'BACKUP_RETENTION_R2_ACCESS_KEY_ID' : 'BACKUP_R2_ACCESS_KEY_ID');
  const secretAccessKey = required(retention ? 'BACKUP_RETENTION_R2_SECRET_ACCESS_KEY' : 'BACKUP_R2_SECRET_ACCESS_KEY');
  if (bucket === process.env.R2_BUCKET?.trim() || accessKeyId === process.env.R2_ACCESS_KEY_ID?.trim() ||
      secretAccessKey === process.env.R2_SECRET_ACCESS_KEY?.trim()) {
    throw new Error('Backup bucket and credentials must be separate from general file storage');
  }
  return new R2BackupStore({ accountId: required('BACKUP_R2_ACCOUNT_ID'), bucket, accessKeyId, secretAccessKey });
}
