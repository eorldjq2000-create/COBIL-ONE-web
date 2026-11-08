import crypto from 'node:crypto';
import type { RestoreDrillOptions, RestoreDrillResult, VerificationReport } from './types';
import { getEncryptionKey, decryptBackupBuffer } from './crypto';
import { runPgRestore, parseDatabaseUrl } from './pgCommand';
import { resolveStore } from './storeHelper';
import { withDbClient, recordRestoreDrill } from './auditLog';

const VERIFY_TABLES = ['app.company', 'app.tax_unit', 'app.branch'];

async function getTableRowCounts(dbUrl: string, tables: string[]): Promise<Record<string, number>> {
  return await withDbClient(dbUrl, async (client) => {
    const counts: Record<string, number> = {};
    for (const table of tables) {
      try {
        const res = await client.query(`SELECT COUNT(*)::bigint AS cnt FROM ${table}`);
        counts[table] = Number(res.rows[0].cnt);
      } catch {
        counts[table] = 0;
      }
    }
    return counts;
  });
}

export async function runRestoreDrill(options: RestoreDrillOptions): Promise<RestoreDrillResult> {
  const startTime = Date.now();
  const drilledAt = new Date();
  const key = getEncryptionKey(options.encryptionKey);
  const store = resolveStore(options.storageDir);

  const targetParsed = parseDatabaseUrl(options.targetDatabaseUrl);
  const targetEnv = targetParsed.database || 'target_db';

  // 1. 암호화된 백업 파일 다운로드
  const cipherBytes = await store.get(options.objectKey);

  // 2. 복호화 (메모리에서 수행, 실패 시 인증 태그 에러)
  const plainDump = decryptBackupBuffer(cipherBytes, key);

  // 3. pg_restore 실행
  await runPgRestore(plainDump, {
    targetDatabaseUrl: options.targetDatabaseUrl,
    pgRestorePath: options.pgRestorePath,
  });

  // 4. 복구 검증: 행 수 비교
  const targetCounts = await getTableRowCounts(options.targetDatabaseUrl, VERIFY_TABLES);
  let sourceCounts: Record<string, number> = {};
  if (options.sourceDatabaseUrl) {
    sourceCounts = await getTableRowCounts(options.sourceDatabaseUrl, VERIFY_TABLES);
  } else {
    sourceCounts = targetCounts;
  }

  const verifiedTables: VerificationReport['verifiedTables'] = {};
  let allMatched = true;
  let totalRestoredRows = 0;

  for (const table of VERIFY_TABLES) {
    const actual = targetCounts[table] ?? 0;
    const expected = sourceCounts[table] ?? actual;
    const match = actual === expected && actual > 0;
    if (!match) allMatched = false;
    totalRestoredRows += actual;
    verifiedTables[table] = { expected, actual, match };
  }

  const elapsedSeconds = Math.max(1, Math.round((Date.now() - startTime) / 1000));
  const verificationReport: VerificationReport = {
    targetDatabase: targetEnv,
    verifiedTables,
    allMatched,
  };

  // 5. Audit Log: app.restore_drill 기록 (companyId 지정 시에만)
  const companyId =
    options.companyId?.trim() || process.env.BACKUP_RECORD_COMPANY_ID?.trim() || undefined;
  let drillId: string = crypto.randomUUID();

  if (companyId) {
    const logDbUrl = options.targetDatabaseUrl;
    drillId = await withDbClient(logDbUrl, async (client) => {
      return await recordRestoreDrill({
        client,
        companyId,
        backupRunId: options.backupRunId || drillId,
        targetEnvironment: targetEnv,
        status: allMatched ? 'SUCCESS' : 'FAILED',
        restoredRowCount: totalRestoredRows,
        elapsedSeconds,
        drilledAt,
        drilledBy: options.drilledBy,
        verificationReport,
      });
    });
  } else {
    console.log(
      `[Restore Drill Log] companyId not specified, skipped app.restore_drill record. status=${allMatched ? 'SUCCESS' : 'FAILED'} rows=${totalRestoredRows} elapsed=${elapsedSeconds}s`
    );
  }

  return {
    drillId,
    backupRunId: options.backupRunId,
    status: allMatched ? 'SUCCESS' : 'FAILED',
    targetEnvironment: targetEnv,
    restoredRowCount: totalRestoredRows,
    elapsedSeconds,
    drilledAt,
    verificationReport,
  };
}
