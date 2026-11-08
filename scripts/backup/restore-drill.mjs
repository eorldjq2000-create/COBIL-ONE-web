#!/usr/bin/env node
import './runtime.mjs';

const { runRestoreDrill } = await import('../../src/server/backup/restoreService.ts');
const { withDbClient } = await import('../../src/server/backup/auditLog.ts');

async function getLatestBackupRun(dbUrl) {
  return await withDbClient(dbUrl, async (client) => {
    const res = await client.query(
      `SELECT id, company_id, object_key FROM app.backup_run
       WHERE status = 'SUCCESS' AND object_key IS NOT NULL
       ORDER BY started_at DESC LIMIT 1`
    );
    if (res.rows.length === 0) {
      throw new Error('No successful backup_run found in source database');
    }
    return res.rows[0];
  });
}

async function main() {
  const targetDbUrl = process.env.TARGET_DATABASE_URL;
  if (!targetDbUrl?.trim()) {
    console.error('[Restore Drill Error] TARGET_DATABASE_URL is required (must not be production db)');
    process.exit(1);
  }

  const sourceDbUrl = process.env.DATABASE_URL || process.env.PG_DATABASE_URL;

  if (!process.env.BACKUP_ENCRYPTION_KEY?.trim()) {
    console.error('[Restore Drill Error] BACKUP_ENCRYPTION_KEY environment variable is required');
    process.exit(1);
  }

  console.log(`[Restore Drill] Starting quarterly restore drill rehearsal at ${new Date().toISOString()}`);

  try {
    let objectKey = process.env.OBJECT_KEY;
    let backupRunId = process.env.BACKUP_RUN_ID;
    let companyId =
      process.env.BACKUP_RECORD_COMPANY_ID?.trim() || process.env.COMPANY_ID?.trim() || undefined;

    if (!objectKey && sourceDbUrl) {
      try {
        const latest = await getLatestBackupRun(sourceDbUrl);
        objectKey = latest.object_key;
        backupRunId = latest.id;
        companyId = companyId || latest.company_id;
      } catch {
        // backup_run이 비어있거나 회사 ID가 지정되지 않은 플랫폼 백업일 수 있음
      }
    }

    if (!objectKey) {
      console.error('[Restore Drill Error] OBJECT_KEY is required');
      process.exit(1);
    }

    const res = await runRestoreDrill({
      companyId,
      backupRunId,
      objectKey,
      targetDatabaseUrl: targetDbUrl,
      sourceDatabaseUrl: sourceDbUrl,
    });

    if (res.status !== 'SUCCESS' || !res.verificationReport.allMatched) {
      console.error('[Restore Drill FAILED] Restore or verification failed; see durable drill record');
      process.exitCode = 1;
      return;
    }
    console.log(`[Restore Drill SUCCESS] rows=${res.restoredRowCount} elapsed=${res.elapsedSeconds}s`);
  } catch {
    console.error('[Restore Drill FAILED] Restore was rejected or failed');
    process.exitCode = 1;
  }
}

main();
