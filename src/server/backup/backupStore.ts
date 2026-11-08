import type { Readable } from 'node:stream';
import type { ObjectStore } from '../storage/objectStore';

export interface BackupStore extends ObjectStore {
  upload(key: string, source: Readable): Promise<void>;
  download(key: string): Promise<Readable>;
  keys(): AsyncIterable<string>;
}

export const MAX_METADATA_BYTES = 4 * 1024 * 1024;
export async function smallBuffer(source: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of source) {
    length += chunk.length;
    if (length > MAX_METADATA_BYTES) throw new Error('Backup metadata exceeds size limit');
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}
