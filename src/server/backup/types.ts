export type BackupType = 'DAILY_SNAPSHOT' | 'MANUAL' | 'EXPORT';
export type BackupStatus = 'IN_PROGRESS' | 'SUCCESS' | 'FAILED';

export interface DatabaseIdentity {
  database: string;
  address: string | null;
  port: number | null;
  systemIdentifier: string;
}

export interface BackupOptions {
  companyId?: string;
  backupType?: BackupType;
  databaseUrl?: string;
  storageDir?: string;
  encryptionKey?: string;
  pgDumpPath?: string;
  metadata?: Record<string, unknown>;
}

export interface BackupResult {
  runId: string;
  companyId?: string;
  backupType: BackupType;
  status: BackupStatus;
  objectKey: string;
  sizeBytes: number;
  checksum: string;
  rowCount: number;
  manifestKey: string;
  startedAt: Date;
  completedAt: Date;
}

export interface BackupManifest {
  runId?: string;
  backupType: BackupType;
  status: BackupStatus;
  objectKey: string;
  sizeBytes: number;
  checksum: string;
  rowCount: number;
  startedAt: string;
  completedAt: string;
  companyId?: string | null;
  sourceIdentity: DatabaseIdentity;
  tableRowCounts: Record<string, number>;
}

export interface RestoreDrillOptions {
  companyId?: string;
  backupRunId?: string;
  objectKey: string;
  targetDatabaseUrl: string;
  sourceDatabaseUrl?: string;
  storageDir?: string;
  encryptionKey?: string;
  pgRestorePath?: string;
  drilledBy?: string;
}

export interface VerificationReport {
  targetDatabase: string;
  verifiedTables: Record<string, { expected: number; actual: number; match: boolean }>;
  allMatched: boolean;
  notes?: string;
}

export interface RestoreDrillResult {
  drillId: string;
  backupRunId?: string;
  status: BackupStatus;
  targetEnvironment: string;
  restoredRowCount: number;
  elapsedSeconds: number;
  drilledAt: Date;
  verificationReport: VerificationReport;
}
