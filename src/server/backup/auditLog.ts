import { Client } from 'pg';
import crypto from 'node:crypto';
import type { BackupType, BackupStatus, VerificationReport } from './types';
import { parseDatabaseUrl } from './pgConnection';

export async function withDbClient<T>(
  databaseUrl: string,
  fn: (client: Client) => Promise<T>
): Promise<T> {
  const parsed = parseDatabaseUrl(databaseUrl);
  if (!parsed.connectionString) throw new Error('Database URL is required');
  const client = new Client({ connectionString: parsed.connectionString,
    connectionTimeoutMillis: 10_000, query_timeout: 120_000 });
  try {
    await client.connect();
    return await fn(client);
  } finally {
    await client.end().catch(() => {});
  }
}

export async function insertBackupRunStart(params: {
  client: Client;
  companyId: string;
  backupType: BackupType;
  metadata?: Record<string, unknown>;
}): Promise<{ id: string; startedAt: Date }> {
  const id = crypto.randomUUID();
  const startedAt = new Date();
  await params.client.query(
    `INSERT INTO app.backup_run (id, company_id, backup_type, started_at, status, meta)
     VALUES ($1, $2, $3, $4, 'IN_PROGRESS', $5)`,
    [id, params.companyId, params.backupType, startedAt, JSON.stringify(params.metadata || {})]
  );
  return { id, startedAt };
}

export async function updateBackupRunComplete(params: {
  client: Client;
  runId: string;
  status: BackupStatus;
  objectKey: string;
  sizeBytes: number;
  checksum: string;
  completedAt: Date;
}): Promise<void> {
  await params.client.query(
    `UPDATE app.backup_run
     SET status = $1, object_key = $2, size_bytes = $3, checksum = $4, completed_at = $5
     WHERE id = $6`,
    [
      params.status,
      params.objectKey,
      params.sizeBytes,
      params.checksum,
      params.completedAt,
      params.runId,
    ]
  );
}

export async function recordRestoreDrill(params: {
  id?: string;
  client: Client;
  companyId: string;
  backupRunId: string;
  targetEnvironment: string;
  status: BackupStatus;
  restoredRowCount: number;
  elapsedSeconds: number;
  drilledAt: Date;
  drilledBy?: string;
  verificationReport: VerificationReport;
}): Promise<string> {
  const id = params.id || crypto.randomUUID();
  await params.client.query(
    `INSERT INTO app.restore_drill (
       id, company_id, backup_run_id, drilled_at, drilled_by, target_environment,
       status, restored_row_count, elapsed_seconds, verification_report
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      id,
      params.companyId,
      params.backupRunId,
      params.drilledAt,
      params.drilledBy || null,
      params.targetEnvironment,
      params.status,
      params.restoredRowCount,
      params.elapsedSeconds,
      JSON.stringify(params.verificationReport),
    ]
  );
  return id;
}
