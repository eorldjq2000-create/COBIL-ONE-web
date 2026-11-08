import { createCipheriv, createDecipheriv, createHash, randomBytes, type DecipherGCM } from 'node:crypto';
import { Readable, Transform } from 'node:stream';
import { BACKUP_MAGIC, IV_LENGTH, TAG_LENGTH, HEADER_LENGTH } from './crypto';

export const STREAM_CHUNK_BYTES = 64 * 1024;
const STREAM_VERSION = 2;

async function* chunks(source: Readable) {
  for await (const value of source) {
    const chunk = Buffer.isBuffer(value) ? value : Buffer.from(value);
    for (let offset = 0; offset < chunk.length; offset += STREAM_CHUNK_BYTES) {
      yield chunk.subarray(offset, offset + STREAM_CHUNK_BYTES);
    }
  }
}

export function encryptStream(source: Readable, key: Buffer): Readable {
  const output = Readable.from((async function* () {
    const iv = randomBytes(IV_LENGTH);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    yield Buffer.concat([BACKUP_MAGIC, Buffer.from([STREAM_VERSION]), iv]);
    for await (const chunk of chunks(source)) yield cipher.update(chunk);
    yield cipher.final();
    yield cipher.getAuthTag();
  })(), { objectMode: false, highWaterMark: STREAM_CHUNK_BYTES });
  output.once('close', () => source.destroy());
  return output;
}

export function decryptStream(source: Readable, key: Buffer): Readable {
  const output = Readable.from((async function* () {
    let pending = Buffer.alloc(0);
    let decipher: DecipherGCM | undefined;
    let version = 0;
    for await (const chunk of chunks(source)) {
      pending = Buffer.concat([pending, chunk]);
      if (!decipher) {
        if (pending.length < 5) continue;
        if (!pending.subarray(0, 4).equals(BACKUP_MAGIC)) throw new Error('Invalid backup header magic');
        version = pending[4];
        if (version !== 1 && version !== STREAM_VERSION) throw new Error('Unsupported backup version');
        const headerLength = version === 1 ? HEADER_LENGTH : 5 + IV_LENGTH;
        if (pending.length < headerLength) continue;
        decipher = createDecipheriv('aes-256-gcm', key, pending.subarray(5, 5 + IV_LENGTH));
        if (version === 1) decipher.setAuthTag(pending.subarray(5 + IV_LENGTH, HEADER_LENGTH));
        pending = pending.subarray(headerLength);
      }
      const length = Math.max(0, pending.length - (version === STREAM_VERSION ? TAG_LENGTH : 0));
      if (length) yield decipher.update(pending.subarray(0, length));
      pending = Buffer.from(pending.subarray(length));
    }
    if (!decipher || (version === STREAM_VERSION && pending.length !== TAG_LENGTH)) {
      throw new Error('Encrypted backup is truncated');
    }
    if (version === STREAM_VERSION) decipher.setAuthTag(pending);
    yield decipher.final();
  })(), { objectMode: false, highWaterMark: STREAM_CHUNK_BYTES });
  output.once('close', () => source.destroy());
  return output;
}

export function streamMeter() {
  const hash = createHash('sha256');
  let sizeBytes = 0;
  const stream = new Transform({ highWaterMark: STREAM_CHUNK_BYTES,
    transform(chunk: Buffer, _encoding, callback) {
      sizeBytes += chunk.length;
      hash.update(chunk);
      callback(null, chunk);
    },
  });
  return { stream, result: () => ({ sizeBytes, checksum: hash.digest('hex') }) };
}
