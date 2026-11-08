#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

if (!process.env.__TSX_BOOTSTRAPPED) {
  const isWin = process.platform === 'win32';
  const npxCmd = isWin ? 'npx.cmd' : 'npx';
  const filePath = fileURLToPath(import.meta.url);
  const result = spawnSync(npxCmd, ['tsx', filePath, ...process.argv.slice(2)], {
    stdio: 'inherit',
    env: { ...process.env, __TSX_BOOTSTRAPPED: '1' },
    shell: isWin,
  });
  process.exit(result.status ?? 0);
}

const { runBackup } = await import('../../src/server/backup/backupService.ts');
const { withDbClient } = await import('../../src/server/backup/auditLog.ts');

async function resolveCompanyId(dbUrl) {
  if (process.env.COMPANY_ID?.trim()) {
    return process.env.COMPANY_ID.trim();
  }
  return await withDbClient(dbUrl, async (client) => {
    const res = await client.query('SELECT id FROM app.company ORDER BY created_at ASC LIMIT 1');
    if (res.rows.length === 0) {
      throw new Error('No company found in database to attach backup_run record');
    }
    return res.rows[0].id;
  });
}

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
    const companyId = await resolveCompanyId(dbUrl);
    const result = await runBackup({
      companyId,
      backupType: 'DAILY_SNAPSHOT',
      databaseUrl: dbUrl,
      metadata: { trigger: 'cron_hourly', platform: process.platform },
    });

    const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
    console.log(`[Backup SUCCESS] Object Key: ${result.objectKey}`);
    console.log(`[Backup SUCCESS] Size: ${(result.sizeBytes / 1024).toFixed(2)} KB, Checksum: ${result.checksum.slice(0, 16)}...`);
    console.log(`[Backup SUCCESS] Completed in ${elapsed}s, RunId: ${result.runId}`);
  } catch (err) {
    console.error('[Backup FAILED]', err.message);
    process.exit(1);
  }
}

main();
