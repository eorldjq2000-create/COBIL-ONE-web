#!/usr/bin/env node
import './runtime.mjs';

const { runBackup } = await import('../../src/server/backup/backupService.ts');

async function main() {
  const dbUrl = process.env.DATABASE_URL || process.env.PG_DATABASE_URL;
  if (!dbUrl?.trim()) {
    console.error('[Backup Error] DATABASE_URL environment variable is required');
    process.exit(1);
  }

  if (!process.env.BACKUP_ENCRYPTION_KEY?.trim()) {
    console.error('[Backup Error] BACKUP_ENCRYPTION_KEY environment variable is required');
    process.exit(1);
  }

  const startTime = Date.now();
  console.log(`[Backup] Starting PostgreSQL backup run at ${new Date().toISOString()}`);

  try {
    const companyId =
      process.env.BACKUP_RECORD_COMPANY_ID?.trim() || process.env.COMPANY_ID?.trim() || undefined;
    const result = await runBackup({
      companyId,
      backupType: 'DAILY_SNAPSHOT',
      databaseUrl: dbUrl,
      metadata: { trigger: 'cron_hourly', platform: process.platform },
    });

    const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
    console.log(`[Backup SUCCESS] Object Key: ${result.objectKey}`);
    console.log(`[Backup SUCCESS] Size: ${(result.sizeBytes / 1024).toFixed(2)} KB`);
    console.log(`[Backup SUCCESS] Completed in ${elapsed}s, RunId: ${result.runId}`);
  } catch {
    console.error('[Backup FAILED] Backup failed; inspect configuration and backup_run status');
    process.exitCode = 1;
  }
}

main();
