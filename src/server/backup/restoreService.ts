import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { RestoreDrillOptions, RestoreDrillResult, VerificationReport } from './types';
import { getEncryptionKey } from './crypto';
import { decryptStream, streamMeter } from './cryptoStream';
import { runPgRestore } from './pgCommand';
import { validateRestoreDatabaseUrl } from './pgConnection';
import { resolveStore } from './storeHelper';
import { withDbClient, recordRestoreDrill } from './auditLog';
import { createSandbox, dropSandbox, databaseIdentity, sameDatabase, tableRowCounts } from './databaseSafety';
import { readManifest } from './manifest';

export function assertBackupObjectKeyOwnership(objectKey: string, companyId?: string): void {
  const trimmed = objectKey?.trim() || '';
  if (!trimmed || trimmed.startsWith('/') || trimmed.includes('\\') || trimmed.includes('\0')) {
    throw new Error('Invalid backup object key');
  }
  const segments = trimmed.split('/');
  if (segments.some((seg) => !seg || seg === '.' || seg === '..')) {
    throw new Error('Invalid backup object key');
  }
  if (!trimmed.startsWith('backups/')) {
    throw new Error('Backup object key must reside under backups/');
  }
  if (companyId) {
    const trimmedCompany = companyId.trim();
    if (!trimmed.startsWith(`backups/${trimmedCompany}/`)) {
      throw new Error('Backup object key does not belong to the specified company');
    }
  }
}

export async function runRestoreDrill(options: RestoreDrillOptions): Promise<RestoreDrillResult> {
  const started = Date.now();
  const drilledAt = new Date();
  const explicitCompanyId = options.companyId?.trim() || process.env.BACKUP_RECORD_COMPANY_ID?.trim() || undefined;
  assertBackupObjectKeyOwnership(options.objectKey, explicitCompanyId);
  validateRestoreDatabaseUrl(options.targetDatabaseUrl);

  const key = getEncryptionKey(options.encryptionKey);
  const store = resolveStore(options.storageDir);
  const manifest = await readManifest(store, options.objectKey);
  if (explicitCompanyId && manifest.companyId && manifest.companyId !== explicitCompanyId) {
    throw new Error('Backup manifest does not belong to the specified company');
  }

  const sourceUrl = options.sourceDatabaseUrl || process.env.DATABASE_URL;
  if (sourceUrl) {
    const source = await withDbClient(sourceUrl, databaseIdentity);
    if (!sameDatabase(source, manifest.sourceIdentity)) throw new Error('Source database identity differs from manifest');
  }
  const companyId = explicitCompanyId || manifest.companyId || undefined;
  if (companyId && !sourceUrl) throw new Error('Source database is required for durable restore audit');
  if (options.backupRunId && options.backupRunId !== manifest.runId) throw new Error('Backup run differs from manifest');

  const sandbox = await createSandbox(options.targetDatabaseUrl, manifest.sourceIdentity);
  const verificationReport: VerificationReport = { targetDatabase: sandbox.name, verifiedTables: {}, allMatched: false };
  let status: RestoreDrillResult['status'] = 'FAILED';
  let restoredRowCount = 0;
  let temporary: string | undefined;
  let stage = 'download';
  try {
    temporary = await mkdtemp(join(tmpdir(), 'cobil-restore-'));
    const encryptedFile = join(temporary, 'backup.enc');
    const meter = streamMeter();
    await pipeline(
      await store.download(options.objectKey),
      meter.stream,
      createWriteStream(encryptedFile, { flags: 'wx', mode: 0o600, highWaterMark: 65536 }),
    );
    const actual = meter.result();
    if (actual.sizeBytes !== manifest.sizeBytes || actual.checksum !== manifest.checksum) {
      throw new Error('Backup integrity mismatch');
    }
    stage = 'authentication';
    // Verify the whole GCM tag before any SQL executes; only ciphertext is staged on disk.
    await pipeline(decryptStream(createReadStream(encryptedFile), key), new Writable({
      write(_chunk, _encoding, callback) { callback(); },
    }));
    stage = 'restore';
    const dump = decryptStream(createReadStream(encryptedFile), key);
    try {
      await runPgRestore(dump, { targetDatabaseUrl: sandbox.url, pgRestorePath: options.pgRestorePath });
    } finally { dump.destroy(); }
    stage = 'verification';
    const counts = await withDbClient(sandbox.url, tableRowCounts);
    const tables = new Set([...Object.keys(manifest.tableRowCounts), ...Object.keys(counts)]);
    for (const table of tables) {
      const expected = manifest.tableRowCounts[table] ?? -1;
      const foundCount = counts[table] ?? -1;
      verificationReport.verifiedTables[table] = { expected, actual: foundCount, match: expected >= 0 && expected === foundCount };
      restoredRowCount += Math.max(0, foundCount);
    }
    verificationReport.allMatched = Object.values(verificationReport.verifiedTables).every((table) => table.match);
    if (verificationReport.allMatched) status = 'SUCCESS';
    else verificationReport.notes = 'Table row count verification failed';
  } catch {
    verificationReport.notes = `Restore drill failed during ${stage}`;
  } finally {
    const cleanup = await Promise.allSettled([
      dropSandbox(sandbox),
      temporary ? rm(temporary, { recursive: true, force: true }) : Promise.resolve(),
    ]);
    if (cleanup.some((res) => res.status === 'rejected')) {
      status = 'FAILED';
      verificationReport.allMatched = false;
      verificationReport.notes = 'Restore drill cleanup failed';
    }
  }
  const result: RestoreDrillResult = {
    drillId: randomUUID(), backupRunId: manifest.runId, status, targetEnvironment: sandbox.name,
    restoredRowCount, elapsedSeconds: Math.max(1, Math.round((Date.now() - started) / 1000)),
    drilledAt, verificationReport,
  };
  if (companyId && sourceUrl) {
    try {
      await withDbClient(sourceUrl, (client) => recordRestoreDrill({
        id: result.drillId, client, companyId, backupRunId: manifest.runId, targetEnvironment: sandbox.name,
        status, restoredRowCount, elapsedSeconds: result.elapsedSeconds, drilledAt,
        drilledBy: options.drilledBy, verificationReport,
      }));
    } catch {
      result.status = 'FAILED';
      verificationReport.allMatched = false;
      verificationReport.notes = 'Restore drill audit persistence failed';
    }
  }
  await store.put(`${options.objectKey}.restore-${result.drillId}.json`, Buffer.from(JSON.stringify(result)), 'application/json');
  return result;
}
