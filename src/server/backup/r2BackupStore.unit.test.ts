import { afterEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { R2BackupStore, UPLOAD_PART_BYTES } from './r2BackupStore';

const createStore = () => new R2BackupStore({ accountId: randomUUID(), bucket: 'dedicated-backups',
  accessKeyId: randomUUID(), secretAccessKey: randomUUID() });

describe('bounded R2 backup transport', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
  it('uploads ordered fixed-size parts without sending the whole dump in one request', async () => {
    const requests: Array<{ method: string; bytes: number; part: string | null }> = [];
    vi.stubGlobal('fetch', vi.fn(async (input: string, init: RequestInit) => {
      const url = new URL(input), bytes = (init.body as Uint8Array | undefined)?.byteLength || 0;
      requests.push({ method: init.method!, bytes, part: url.searchParams.get('partNumber') });
      expect(init.redirect).toBe('error');
      if (url.searchParams.has('uploads')) return new Response('<InitiateMultipartUploadResult><UploadId>upload-fixture</UploadId></InitiateMultipartUploadResult>');
      if (init.method === 'PUT') return new Response(null, { headers: { etag: `"part-${requests.length}"` } });
      return new Response('<CompleteMultipartUploadResult/>');
    }));
    const chunk = Buffer.alloc(65536, 7);
    const source = Readable.from((async function* () { for (let i = 0; i < 513; i++) yield chunk; })(), { objectMode: false });
    await createStore().upload('backups/stream.pgdump.enc', source);
    const parts = requests.filter((request) => request.method === 'PUT');
    expect(parts.map((part) => part.part)).toEqual(['1', '2', '3', '4', '5']);
    expect(parts.map((part) => part.bytes)).toEqual([UPLOAD_PART_BYTES, UPLOAD_PART_BYTES, UPLOAD_PART_BYTES, UPLOAD_PART_BYTES, 65536]);
    expect(requests).toHaveLength(7);
  });

  it.each(['part', 'completion'])('aborts multipart uploads after %s failure', async (failure) => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: string, init: RequestInit) => {
      const url = new URL(input); calls.push(init.method!);
      if (url.searchParams.has('uploads')) return new Response('<UploadId>fixture</UploadId>');
      if (init.method === 'DELETE') return new Response(null, { status: 204 });
      if (init.method === 'PUT') return failure === 'part' ? new Response(null, { status: 503 }) : new Response(null, { headers: { etag: 'fixture' } });
      return new Response('<Error><Code>InternalError</Code></Error>');
    }));
    await expect(createStore().upload('backups/failure.pgdump.enc', Readable.from([Buffer.from('fixture')]))).rejects.toThrow();
    expect(calls.at(-1)).toBe('DELETE');
  });

  it('streams downloads and follows listing continuation tokens', async () => {
    const pages: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: string) => {
      const url = new URL(input);
      if (!url.searchParams.has('list-type')) return new Response(Buffer.from('encrypted fixture'));
      const token = url.searchParams.get('continuation-token') || ''; pages.push(token);
      return new Response(token ? '<ListBucketResult><Key>backups/b</Key><IsTruncated>false</IsTruncated></ListBucketResult>' :
        '<ListBucketResult><Key>backups/a</Key><IsTruncated>true</IsTruncated><NextContinuationToken>next&amp;page</NextContinuationToken></ListBucketResult>');
    }));
    const store = createStore();
    expect(await Array.fromAsync(store.keys())).toEqual(['backups/a', 'backups/b']);
    expect(pages).toEqual(['', 'next&page']);
    const bytes: Buffer[] = [];
    for await (const chunk of await store.download('backups/a')) bytes.push(Buffer.from(chunk));
    expect(Buffer.concat(bytes).toString()).toBe('encrypted fixture');
  });

  it('rejects truncated listings instead of reporting successful cleanup', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<ListBucketResult><IsTruncated>true</IsTruncated></ListBucketResult>')));
    await expect(Array.fromAsync(createStore().keys())).rejects.toThrow(/Incomplete/);
  });
});
