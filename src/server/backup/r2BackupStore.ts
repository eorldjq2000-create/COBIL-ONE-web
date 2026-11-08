import { Readable } from 'node:stream';
import { R2ObjectStore, type R2Config } from '../storage/r2';
import { assertSafeObjectKey, encodeS3Component } from '../storage/keys';
import { signS3Request } from '../storage/sigv4';
import { safeFetch } from '../outbound';
import { smallBuffer, MAX_METADATA_BYTES, type BackupStore } from './backupStore';

export const UPLOAD_PART_BYTES = 8 * 1024 * 1024;
const escapeXml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unescapeXml = (value: string) => value.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const xmlValues = (xml: string, tag: string) => [...xml.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))].map((match) => unescapeXml(match[1]));

export class R2BackupStore extends R2ObjectStore implements BackupStore {
  private readonly backupConfig: R2Config;
  constructor(config: R2Config) { super(config); this.backupConfig = { ...config }; }

  private async send(method: string, key: string, query: Record<string, string> = {}, body?: Uint8Array) {
    if (key) assertSafeObjectKey(key);
    const url = new URL(`https://${this.backupConfig.accountId}.r2.cloudflarestorage.com/` +
      `${this.bucket}/${key.split('/').map(encodeS3Component).join('/')}`);
    for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
    const headers = signS3Request({ ...this.backupConfig, method, url, body });
    const response = await safeFetch(url, { method, headers,
      body: body === undefined ? undefined : new Uint8Array(body),
      signal: AbortSignal.timeout(120_000), redirect: 'error' });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`Backup object store ${method} failed (${response.status})`);
    }
    return response;
  }

  private async xml(response: Response): Promise<string> {
    return response.body ? (await smallBuffer(Readable.fromWeb(response.body as never))).toString('utf8') : '';
  }

  async upload(key: string, source: Readable): Promise<void> {
    const started = await this.xml(await this.send('POST', key, { uploads: '' }));
    const uploadId = xmlValues(started, 'UploadId')[0];
    if (!uploadId) throw new Error('Backup multipart upload did not return an identifier');
    const parts: string[] = [];
    let buffer = Buffer.allocUnsafe(UPLOAD_PART_BYTES);
    let length = 0;
    const uploadPart = async () => {
      if (parts.length >= 10_000) throw new Error('Backup exceeds multipart part limit');
      const response = await this.send('PUT', key, { uploadId, partNumber: String(parts.length + 1) }, buffer.subarray(0, length));
      const etag = response.headers.get('etag');
      await response.body?.cancel();
      if (!etag) throw new Error('Backup multipart upload did not return a part tag');
      parts.push(`<Part><PartNumber>${parts.length + 1}</PartNumber><ETag>${escapeXml(etag)}</ETag></Part>`);
      length = 0;
    };
    try {
      for await (const value of source) {
        const chunk = Buffer.isBuffer(value) ? value : Buffer.from(value);
        for (let offset = 0; offset < chunk.length;) {
          const copied = chunk.copy(buffer, length, offset, offset + Math.min(chunk.length - offset, buffer.length - length));
          offset += copied;
          length += copied;
          if (length === buffer.length) await uploadPart();
        }
      }
      if (length || !parts.length) await uploadPart();
      const completed = await this.xml(await this.send('POST', key, { uploadId },
        Buffer.from(`<CompleteMultipartUpload>${parts.join('')}</CompleteMultipartUpload>`)));
      if (!completed.includes('<CompleteMultipartUploadResult') || completed.includes('<Error>')) {
        throw new Error('Backup multipart completion failed');
      }
    } catch (error) {
      source.destroy();
      const aborted = await this.send('DELETE', key, { uploadId });
      await aborted.body?.cancel();
      throw error;
    } finally { buffer = Buffer.alloc(0); }
  }

  async download(key: string): Promise<Readable> {
    const response = await this.send('GET', key);
    if (!response.body) throw new Error('Backup object has no body');
    return Readable.fromWeb(response.body as never);
  }
  async get(key: string): Promise<Uint8Array> { return smallBuffer(await this.download(key)); }
  async put(key: string, body: Uint8Array, mime: string): Promise<void> {
    if (body.byteLength > MAX_METADATA_BYTES) throw new Error('Use streaming upload for backup data');
    await super.put(key, body, mime);
  }

  async *keys(): AsyncIterable<string> {
    let token = '';
    do {
      const xml = await this.xml(await this.send('GET', '', { 'list-type': '2', prefix: 'backups/',
        ...(token ? { 'continuation-token': token } : {}) }));
      if (!xml.includes('<ListBucketResult')) throw new Error('Invalid backup listing response');
      for (const key of xmlValues(xml, 'Key')) { assertSafeObjectKey(key); yield key; }
      const next = xmlValues(xml, 'NextContinuationToken')[0] || '';
      if (xmlValues(xml, 'IsTruncated')[0] === 'true' && (!next || next === token)) {
        throw new Error('Incomplete backup listing');
      }
      token = next;
    } while (token);
  }
}
