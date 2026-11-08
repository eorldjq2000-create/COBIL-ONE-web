import { afterEach, describe, expect, it, vi } from 'vitest';
import { randomBytes, randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { encryptStream, decryptStream, STREAM_CHUNK_BYTES } from './cryptoStream';
import { decryptBackupBuffer, encryptBackupBuffer } from './crypto';
import { resolveStore } from './storeHelper';
import { pruneBackups, generateBackupKey } from './retention';
import { dropSandbox } from './databaseSafety';
import { parseDatabaseUrl, pgEnvironment } from './pgConnection';

async function collect(source: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of source) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

describe('backup streaming and configuration', () => {
  afterEach(() => vi.unstubAllEnvs());
  it('streams v2 with bounded output chunks and supports both backup formats', async () => {
    const key = randomBytes(32);
    const plain = randomBytes(1024 * 1024);
    const stream = encryptStream(Readable.from([plain]), key);
    const encrypted: Buffer[] = [];
    for await (const chunk of stream) {
      expect(chunk.length).toBeLessThanOrEqual(STREAM_CHUNK_BYTES * 2);
      encrypted.push(Buffer.from(chunk));
    }
    const encoded = Buffer.concat(encrypted);
    // Native comparison checks every byte without expanding a MiB into matcher properties.
    expect(Buffer.from(decryptBackupBuffer(encoded, key)).equals(plain)).toBe(true);
    const fragments = Array.from({ length: encoded.length / 257 + 1 }, (_, i) => encoded.subarray(i * 257, (i + 1) * 257));
    expect((await collect(decryptStream(Readable.from(fragments), key))).equals(plain)).toBe(true);
    expect((await collect(decryptStream(Readable.from([encryptBackupBuffer(plain, key)]), key))).equals(plain)).toBe(true);
  });

  it('rejects wrong keys, truncated tags, altered payload and invalid versions', async () => {
    const key = randomBytes(32);
    const encoded = await collect(encryptStream(Readable.from([randomBytes(100)]), key));
    await expect(collect(decryptStream(Readable.from([encoded]), randomBytes(32)))).rejects.toThrow();
    await expect(collect(decryptStream(Readable.from([encoded.subarray(0, -1)]), key))).rejects.toThrow();
    const altered = Buffer.from(encoded); altered[20] ^= 1;
    await expect(collect(decryptStream(Readable.from([altered]), key))).rejects.toThrow();
    const version = Buffer.from(encoded); version[4] = 99;
    await expect(collect(decryptStream(Readable.from([version]), key))).rejects.toThrow(/version/);
  });

  it.each(['BACKUP_R2_ACCOUNT_ID', 'BACKUP_R2_BUCKET', 'BACKUP_R2_ACCESS_KEY_ID', 'BACKUP_R2_SECRET_ACCESS_KEY'])(
    'fails closed without %s even when general storage is configured', (missing) => {
      for (const name of ['BACKUP_R2_ACCOUNT_ID', 'BACKUP_R2_BUCKET', 'BACKUP_R2_ACCESS_KEY_ID', 'BACKUP_R2_SECRET_ACCESS_KEY']) {
        vi.stubEnv(name, name === 'BACKUP_R2_BUCKET' ? 'dedicated-backups' : randomUUID());
      }
      vi.stubEnv('OBJECT_STORE', 'local'); vi.stubEnv('OBJECT_STORE_DIR', tmpdir());
      vi.stubEnv('R2_BUCKET', 'general-files'); vi.stubEnv(missing, '   ');
      expect(() => resolveStore()).toThrow(missing);
    });

  it('rejects shared general bucket or shared credentials', () => {
    vi.stubEnv('BACKUP_R2_ACCOUNT_ID', randomUUID()); vi.stubEnv('BACKUP_R2_BUCKET', 'dedicated-backups');
    vi.stubEnv('BACKUP_R2_ACCESS_KEY_ID', randomUUID()); vi.stubEnv('BACKUP_R2_SECRET_ACCESS_KEY', randomUUID());
    vi.stubEnv('R2_BUCKET', 'dedicated-backups');
    expect(() => resolveStore()).toThrow(/separate/);
    vi.stubEnv('R2_BUCKET', 'general-files'); vi.stubEnv('R2_ACCESS_KEY_ID', process.env.BACKUP_R2_ACCESS_KEY_ID!);
    expect(() => resolveStore()).toThrow(/separate/);
  });

  it('uses unique execution keys while retaining KST timestamps', () => {
    const now = new Date('2026-11-08T06:00:00Z');
    const a = generateBackupKey(now, randomUUID()), b = generateBackupKey(now, randomUUID());
    expect(a).not.toBe(b); expect(a).toContain('2026-11-08T15-00-00_');
  });

  it('deletes only expired backup artifacts and keeps the exact 30-day boundary', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'cobil-retention-'));
    try {
      const store = resolveStore(directory);
      const old = 'backups/2026/10/2026-10-09T11-59-59.pgdump.enc';
      const boundary = 'backups/2026/10/2026-10-09T12-00-00.pgdump.enc';
      for (const name of [old, `${old}.manifest.json`, `${old}.restore-${randomUUID()}.json`, boundary,
        'backups/2026/10/2026-10-01T00-00-00.keep.txt']) await store.put(name, Buffer.from('fixture'), 'text/plain');
      expect(await pruneBackups(directory, new Date('2026-11-08T12:00:00+09:00'))).toBe(3);
      expect(Buffer.from(await store.get(boundary)).toString()).toBe('fixture');
      expect(await Array.fromAsync(store.keys())).toHaveLength(2);
    } finally { await rm(directory, { recursive: true, force: true }); }
  });

  it('cannot drop databases outside the generated prefix', async () => {
    await expect(dropSandbox({ name: 'postgres', adminUrl: 'invalid' })).rejects.toThrow(/non-sandbox/);
    await expect(dropSandbox({ name: 'cobil_restore_drill_unsafe', adminUrl: 'invalid' })).rejects.toThrow(/non-sandbox/);
  });

  it('decodes database names consistently and rejects connection query overrides', () => {
    expect(parseDatabaseUrl('POSTGRESQL://postgres@LOCALHOST/%63obil').database).toBe('cobil');
    expect(pgEnvironment('postgres://postgres@localhost/cobil?sslmode=require').PGSSLMODE).toBe('require');
    expect(() => parseDatabaseUrl('postgres://postgres@localhost/cobil?host=other')).toThrow(/configuration/);
    expect(() => parseDatabaseUrl('postgres://postgres@localhost/cobil?sslmode=require&sslmode=disable')).toThrow();
    vi.stubEnv('PGUSER', 'ambient_role'); vi.stubEnv('PGHOSTADDR', '192.0.2.1');
    const parsed = parseDatabaseUrl('postgres://LOCALHOST');
    expect(parsed.connectionString).toBe('postgres://postgres@localhost:5432/postgres');
    expect(pgEnvironment(parsed.connectionString!).PGUSER).toBe('postgres');
    expect(pgEnvironment(parsed.connectionString!).PGHOSTADDR).toBeUndefined();
  });
});
