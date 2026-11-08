import crypto from 'node:crypto';
import type { BackupOptions, BackupResult, BackupManifest } from './types';
import { getEncryptionKey, encryptBackupBuffer, computeSha256 } from './crypto';
import { generateBackupKey } from './retention';
import { runPgDump } from './pgCommand';
import { resolveStore } from './storeHelper';
import { withDbClient, insertBackupRunStart, updateBackupRunComplete } from './auditLog';

async function countSourceRows(dbUrl: string): Promise<number> {
  try {
    return await withDbClient(dbUrl, async (client) => {
      let count = 0;
      for (const table of ['app.company', 'app.tax_unit', 'app.branch']) {
        try {
          const res = await client.query(`SELECT count(*)::bigint AS cnt FROM ${table}`);
          count += Number(res.rows[0].cnt);
        } catch {
          // ignore missing tables
        }
      }
      return count;
    });
  } catch {
    return 0;
  }
}

export async function runBackup(options: BackupOptions): Promise<BackupResult> {
  const backupType = options.backupType || 'DAILY_SNAPSHOT';
  const dbUrl = options.databaseUrl || process.env.DATABASE_URL;
  if (!dbUrl) {
    throw new Error('Database URL is required for backup');
  }

  const companyId =
    options.companyId?.trim() || process.env.BACKUP_RECORD_COMPANY_ID?.trim() || undefined;
  const key = getEncryptionKey(options.encryptionKey);
  const store = resolveStore(options.storageDir);

  let runId: string = crypto.randomUUID();
  let startedAt = new Date();

  // 1. Audit Log: start (only when companyId is specified)
  if (companyId) {
    try {
      await withDbClient(dbUrl, async (client) => {
        const res = await insertBackupRunStart({
          client,
          companyId,
          backupType,
          metadata: options.metadata,
        });
        runId = res.id;
        startedAt = res.startedAt;
      });
    } catch (err) {
      throw new Error(`Failed to record backup start in app.backup_run: ${(err as Error).message}`);
    }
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
    const rowCount = await countSourceRows(dbUrl);

    // 5. 매니페스트 JSON 저장 (<object_key>.manifest.json) 및 서버 로그 출력
    const manifestKey = `${objectKey}.manifest.json`;
    const manifestData: BackupManifest = {
      runId,
      backupType,
      status: 'SUCCESS',
      objectKey,
      sizeBytes: encrypted.length,
      checksum,
      rowCount,
      startedAt: startedAt.toISOString(),
      completedAt: completedAt.toISOString(),
      companyId: companyId || null,
    };
    await store.put(
      manifestKey,
      Buffer.from(JSON.stringify(manifestData, null, 2), 'utf8'),
      'application/json'
    );

    console.log(
      `[Backup Manifest] objectKey=${objectKey} status=SUCCESS size=${encrypted.length} checksum=${checksum.slice(0, 16)}... rows=${rowCount} company=${companyId || 'none(platform)'}`
    );

    // 6. Audit Log: complete (only when companyId is specified)
    if (companyId) {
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
    }

    return {
      runId,
      companyId,
      backupType,
      status: 'SUCCESS',
      objectKey,
      sizeBytes: encrypted.length,
      checksum,
      rowCount,
      manifestKey,
      startedAt,
      completedAt,
    };
  } catch (err) {
    const completedAt = new Date();
    if (companyId) {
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
    }
    console.error(`[Backup Error] Backup failed: ${(err as Error).message}`);
    throw err;
  }
}
