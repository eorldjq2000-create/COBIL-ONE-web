#!/usr/bin/env node
import './runtime.mjs';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable, Transform, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const { encryptStream, decryptStream } = await import('../../src/server/backup/cryptoStream.ts');
const { LocalBackupStore } = await import('../../src/server/backup/localBackupStore.ts');
const sizeMiB = Number(process.argv[2] || 512);
if (!Number.isInteger(sizeMiB) || sizeMiB < 1 || sizeMiB > 8192) throw new Error('Size must be 1..8192 MiB');
const directory = await mkdtemp(join(tmpdir(), 'cobil-stream-measure-'));
const store = new LocalBackupStore(directory);
const key = randomBytes(32), chunk = randomBytes(65536);
const baselineRss = process.memoryUsage().rss;
let peakRss = baselineRss, maxChunkBytes = 0, restoredBytes = 0;
const sample = () => { peakRss = Math.max(peakRss, process.memoryUsage().rss); };
try {
  const source = Readable.from((async function* () {
    for (let i = 0; i < sizeMiB * 16; i++) { sample(); yield chunk; }
  })(), { objectMode: false, highWaterMark: 65536 });
  const observer = new Transform({ highWaterMark: 65536, transform(value, _encoding, callback) {
    maxChunkBytes = Math.max(maxChunkBytes, value.length); sample(); callback(null, value);
  } });
  const encrypted = encryptStream(source, key);
  const transfer = pipeline(encrypted, observer);
  await Promise.all([transfer, store.upload('backups/measure.pgdump.enc', observer)]);
  await pipeline(decryptStream(await store.download('backups/measure.pgdump.enc'), key), new Writable({
    write(value, _encoding, callback) { restoredBytes += value.length; sample(); callback(); },
  }));
  if (restoredBytes !== sizeMiB * 1024 * 1024) throw new Error('Round trip size mismatch');
  console.log(JSON.stringify({ sizeMiB, restoredBytes, baselineRss, peakRss,
    rssIncrease: peakRss - baselineRss, maxChunkBytes }));
} finally { await rm(directory, { recursive: true, force: true }); }
