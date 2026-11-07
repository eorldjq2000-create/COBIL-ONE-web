import { randomUUID } from 'node:crypto';
import { link, lstat, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import type { ObjectStore } from './objectStore';
import { assertSafeObjectKey } from './keys';

export class LocalDiskObjectStore implements ObjectStore {
  readonly bucket = 'local';
  private readonly root: string;

  constructor(rootDir: string) {
    if (!rootDir?.trim()) throw new Error('Object store root directory is required');
    this.root = resolve(rootDir);
  }

  private async path(key: string): Promise<string> {
    assertSafeObjectKey(key);
    const segments = key.split('/');
    if (segments.some((part) => !part || part === '.' || /[:*?"<>|]/.test(part) || /[. ]$/.test(part))) {
      throw new Error('Invalid local object key');
    }
    const target = resolve(this.root, ...segments);
    const rel = relative(this.root, target);
    if (!rel || rel === '..' || rel.startsWith(`..${sep}`)) throw new Error('Invalid object key');
    let current = this.root;
    for (const segment of segments) {
      current = join(current, segment);
      try {
        if ((await lstat(current)).isSymbolicLink()) throw new Error('Object key cannot traverse a symlink');
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
        break;
      }
    }
    return target;
  }

  async put(key: string, body: Uint8Array, _mime: string): Promise<void> {
    const target = await this.path(key);
    await mkdir(dirname(target), { recursive: true });
    const temporary = join(dirname(target), `.${randomUUID()}.tmp`);
    try {
      // 먼저 완성된 파일을 게시한다. Windows에서도 같은 원본의 동시 교체가 충돌하지 않는다.
      await writeFile(temporary, body, { flag: 'wx', mode: 0o600 });
      try {
        await link(temporary, target);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
        if (!(await readFile(target)).equals(Buffer.from(body))) await rename(temporary, target);
      }
    } finally {
      await rm(temporary, { force: true });
    }
  }

  async get(key: string): Promise<Uint8Array> {
    return new Uint8Array(await readFile(await this.path(key)));
  }

  async delete(key: string): Promise<void> {
    await rm(await this.path(key), { force: true });
  }
}
