#!/usr/bin/env node
import './runtime.mjs';

try {
  const { pruneBackups } = await import('../../src/server/backup/retention.ts');
  const deleted = await pruneBackups();
  console.log(`[Backup Retention SUCCESS] deleted=${deleted}`);
} catch {
  console.error('[Backup Retention FAILED] Check retention configuration and permissions');
  process.exitCode = 1;
}
