import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';

describe('restore CLI failure status', () => {
  it.each(['FAILED', 'SUCCESS'])('exits 1 for unverified service result (%s)', (status) => {
    const result = spawnSync(process.execPath, [
      '--import=./scripts/backup/fixtures/failed-service.mjs', 'scripts/backup/restore-drill.mjs',
    ], { encoding: 'utf8', env: { ...process.env,
      PGR13_TEST_STATUS: status, OBJECT_KEY: 'backups/cli-fixture.pgdump.enc',
      TARGET_DATABASE_URL: 'postgres://postgres@localhost/cli_fixture',
      BACKUP_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
    } });
    expect(result.status, result.stderr).toBe(1);
    expect(result.stderr).toContain('[Restore Drill FAILED]');
    expect(result.stdout).not.toContain('[Restore Drill SUCCESS]');
  });
});
