import type { BackupOptions, BackupResult } from './types';
import { getEncryptionKey, encryptBackupBuffer, computeSha256 } from './crypto';
import { generateBackupKey } from './retention';
import { runPgDump } from './pgCommand';
import { resolveStore } from './storeHelper';
import { withDbClient, insertBackupRunStart, updateBackupRunComplete } from './auditLog';

export async function runBackup(options: BackupOptions): Promise<BackupResult> {
  const backupType = options.backupType || 'DAILY_SNAPSHOT';
  const dbUrl = options.databaseUrl || process.env.DATABASE_URL;
  if (!dbUrl) {
    throw new Error('Database URL is required for backup');
  }

  const key = getEncryptionKey(options.encryptionKey);
  const store = resolveStore(options.storageDir);

  let runId = '';
  let startedAt = new Date();

  // 1. Audit Log: start
  try {
    await withDbClient(dbUrl, async (client) => {
      const res = await insertBackupRunStart({
        client,
        companyId: options.companyId,
        backupType,
        metadata: options.metadata,
      });
      runId = res.id;
      startedAt = res.startedAt;
    });
  } catch (err) {
    // DB 로그 작성이 실패해도 백업 진행은 가능하도록 하되 에러가 없으면 진행
    throw new Error(`Failed to record backup start in app.backup_run: ${(err as Error).message}`);
  }

  try {
    // 2. pg_dump 실행 (메모리 버퍼로 획득, 평문 디스크 파일 없음)
    const rawDump = await runPgDump({
      databaseUrl: dbUrl,
      pgDumpPath: options.pgDumpPath,
    });

    // 3. AES-256-GCM 암호화
    const encrypted = encryptBackupBuffer(rawDump, key);
    const checksum = computeSha256(encrypted);
    const objectKey = generateBackupKey(startedAt);

    // 4. ObjectStore에 업로드
    await store.put(objectKey, encrypted, 'application/octet-stream');
    const completedAt = new Date();

    // 5. Audit Log: complete
    await withDbClient(dbUrl, async (client) => {
      await updateBackupRunComplete({
        client,
        runId,
        status: 'SUCCESS',
        objectKey,
        sizeBytes: encrypted.length,
        checksum,
        completedAt,
      });
    });

    return {
      runId,
      companyId: options.companyId,
      backupType,
      status: 'SUCCESS',
      objectKey,
      sizeBytes: encrypted.length,
      checksum,
      startedAt,
      completedAt,
    };
  } catch (err) {
    const completedAt = new Date();
    await withDbClient(dbUrl, async (client) => {
      await updateBackupRunComplete({
        client,
        runId,
        status: 'FAILED',
        objectKey: '',
        sizeBytes: 0,
        checksum: '',
        completedAt,
      }).catch(() => {});
    }).catch(() => {});
    throw err;
  }
}
