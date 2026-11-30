import { createReadStream, createWriteStream } from 'node:fs';
import { lstat, mkdir, link, rename, copyFile, constants, rm, readdir } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { LocalDiskObjectStore } from '../storage/localDisk';
import { assertSafeObjectKey } from '../storage/keys';
import type { BackupStore } from './backupStore';
import { smallBuffer, MAX_METADATA_BYTES } from './backupStore';

export class LocalBackupStore extends LocalDiskObjectStore implements BackupStore {
  private readonly storageRoot: string;
  constructor(directory: string) { super(directory); this.storageRoot = resolve(directory); }

  private async safePath(key: string): Promise<string> {
    assertSafeObjectKey(key);
    if (key.split('/').some((part) => !part || /[:*?"<>|]|[. ]$/.test(part))) throw new Error('Invalid backup object key');
    const target = resolve(this.storageRoot, ...key.split('/'));
    if (!relative(this.storageRoot, target) || relative(this.storageRoot, target).startsWith(`..${sep}`)) {
      throw new Error('Invalid backup object path');
    }
    let path = this.storageRoot;
    for (const segment of ['', ...key.split('/')]) {
      path = segment ? join(path, segment) : path;
      try { if ((await lstat(path)).isSymbolicLink()) throw new Error('Backup path cannot traverse a symlink'); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; break; }
    }
    return target;
  }

  async upload(key: string, source: Readable): Promise<void> {
    const target = await this.safePath(key);
    await mkdir(dirname(target), { recursive: true });
    const temporary = join(dirname(target), `.${randomUUID()}.tmp`);
    try {
      await pipeline(source, createWriteStream(temporary, { flags: 'wx', mode: 0o600, highWaterMark: 65536 }));
      try {
        await link(temporary, target);
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        if (code !== 'EPERM' && code !== 'EXDEV' && code !== 'ENOTSUP' && code !== 'ENOSYS' && code !== 'EINVAL') throw err;
        try { await rename(temporary, target); }
        catch (re) {
          if ((re as NodeJS.ErrnoException).code !== 'EXDEV') throw re;
          await copyFile(temporary, target, constants.COPYFILE_EXCL);
        }
      }
    } finally { await rm(temporary, { force: true }); }
  }
  async download(key: string): Promise<Readable> { return createReadStream(await this.safePath(key), { highWaterMark: 65536 }); }
  async get(key: string): Promise<Uint8Array> { return smallBuffer(await this.download(key)); }
  async put(key: string, body: Uint8Array, mime: string): Promise<void> {
    if (body.byteLength > MAX_METADATA_BYTES) throw new Error('Use streaming upload for backup data');
    await super.put(key, body, mime);
  }

  async *keys(): AsyncIterable<string> {
    const walk = async function* (directory: string, prefix: string): AsyncIterable<string> {
      let entries;
      try { entries = await readdir(directory, { withFileTypes: true }); }
      catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return; throw error; }
      for (const entry of entries) {
        if (entry.isSymbolicLink()) throw new Error('Backup listing cannot traverse symlinks');
        const key = `${prefix}${entry.name}`;
        if (entry.isDirectory()) yield* walk(join(directory, entry.name), `${key}/`);
        else yield key;
      }
    };
    yield* walk(await this.safePath('backups'), 'backups/');
  }
}
