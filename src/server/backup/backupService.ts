import { randomUUID } from 'node:crypto';
import type { BackupOptions, BackupResult, BackupManifest } from './types';
import { getEncryptionKey } from './crypto';
import { encryptStream, streamMeter } from './cryptoStream';
import { generateBackupKey } from './retention';
import { runPgDump } from './pgCommand';
import { resolveStore } from './storeHelper';
import { withDbClient, insertBackupRunStart, updateBackupRunComplete } from './auditLog';
import { databaseIdentity, tableRowCounts } from './databaseSafety';

export interface RunBackupOptions extends BackupOptions {
  operatorAuthorized?: boolean;
}

export async function runBackup(options: RunBackupOptions): Promise<BackupResult> {
  const backupType = options.backupType || 'DAILY_SNAPSHOT';
  const dbUrl = options.databaseUrl || process.env.DATABASE_URL;
  if (!dbUrl?.trim()) throw new Error('Database URL is required for backup');
  const companyId = options.companyId?.trim() || process.env.BACKUP_RECORD_COMPANY_ID?.trim() || undefined;
  const key = getEncryptionKey(options.encryptionKey);
  const store = resolveStore(options.storageDir);

  if (companyId && !options.operatorAuthorized) {
    const activeCompanyCount = await withDbClient(dbUrl, async (client) => {
      const res = await client.query<{ cnt: number }>(
        `SELECT count(*)::int AS cnt FROM app.company c WHERE coalesce(to_jsonb(c)->>'status', 'ACTIVE') = 'ACTIVE' AND to_jsonb(c)->>'cancelled_at' IS NULL`,
      );
      return res.rows[0]?.cnt ?? 0;
    });
    if (activeCompanyCount > 1) {
      throw new Error('Multi-tenant database backup requires platform operator authorization');
    }
  }

  let runId: string = randomUUID();
  let startedAt = new Date();
  if (companyId) {
    const start = await withDbClient(dbUrl, (client) => insertBackupRunStart({
      client, companyId, backupType, metadata: options.metadata,
    }));
    runId = start.id;
    startedAt = start.startedAt;
  }
  const baseKey = generateBackupKey(startedAt, runId);
  const objectKey = companyId ? baseKey.replace(/^backups\//, `backups/${companyId}/`) : baseKey;

  try {
    const snapshotData = await withDbClient(dbUrl, async (client) => {
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      try {
        const sourceIdentity = await databaseIdentity(client);
        const counts = await tableRowCounts(client);
        const snapshot = (await client.query('SELECT pg_export_snapshot() AS snapshot')).rows[0].snapshot as string;
        const meter = streamMeter();
        await runPgDump({
          databaseUrl: dbUrl,
          pgDumpPath: options.pgDumpPath,
          snapshot,
          consume: async (dump) => {
            const { pipeline } = await import('node:stream/promises');
            const { PassThrough } = await import('node:stream');
            const destination = new PassThrough({ highWaterMark: 65536 });
            const transfer = pipeline(encryptStream(dump, key), meter.stream, destination);
            const upload = store.upload(objectKey, destination);
            try {
              await Promise.all([transfer, upload]);
            } catch (error) {
              destination.destroy(error instanceof Error ? error : new Error('Backup transfer failed'));
              await Promise.allSettled([transfer, upload]);
              throw error;
            }
          },
        });
        await client.query('COMMIT');
        return { sourceIdentity, tableRowCounts: counts, ...meter.result() };
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      }
    });

    const { sizeBytes, checksum, sourceIdentity, tableRowCounts: counts } = snapshotData;
    const completedAt = new Date();
    const rowCount = Object.values(counts).reduce((sum, count) => sum + count, 0);
    if (!Number.isSafeInteger(rowCount)) throw new Error('Backup row count exceeds supported precision');
    const manifestKey = `${objectKey}.manifest.json`;
    const manifest: BackupManifest = {
      runId, backupType, status: 'SUCCESS', objectKey, sizeBytes, checksum, rowCount,
      startedAt: startedAt.toISOString(), completedAt: completedAt.toISOString(),
      companyId: companyId || null, sourceIdentity, tableRowCounts: counts,
    };
    await store.put(manifestKey, Buffer.from(JSON.stringify(manifest)), 'application/json');
    if (companyId) {
      await withDbClient(dbUrl, (client) => updateBackupRunComplete({
        client, runId, status: 'SUCCESS', objectKey, sizeBytes, checksum, completedAt,
      }));
    }
    console.log(`[Backup] status=SUCCESS bytes=${sizeBytes} tables=${Object.keys(counts).length} rows=${rowCount}`);
    return {
      runId, companyId, backupType, status: 'SUCCESS', objectKey, sizeBytes, checksum,
      rowCount, manifestKey, startedAt, completedAt,
    };
  } catch {
    if (companyId) {
      await withDbClient(dbUrl, (client) => updateBackupRunComplete({
        client, runId, status: 'FAILED', objectKey: '', sizeBytes: 0, checksum: '', completedAt: new Date(),
      })).catch(() => {});
    }
    await store.delete(`${objectKey}.manifest.json`).catch(() => {});
    await store.delete(objectKey).catch(() => {});
    throw new Error('Backup failed; no successful backup was published');
  }
}
