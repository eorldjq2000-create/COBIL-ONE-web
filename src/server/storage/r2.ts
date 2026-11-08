import type { ObjectStore } from './objectStore';
import { assertSafeObjectKey, encodeS3Component } from './keys';
import { signS3Request } from './sigv4';
import { safeFetch } from '../outbound';

export interface R2Config {
  accountId: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export class R2ObjectStore implements ObjectStore {
  readonly bucket: string;
  private readonly config: R2Config;

  constructor(config: R2Config) {
    const values = [config.accountId, config.bucket, config.accessKeyId, config.secretAccessKey];
    if (values.some((value) => typeof value !== 'string' || !value.trim()) ||
      !/^[a-zA-Z0-9-]+$/.test(config.accountId) || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(config.bucket)) {
      throw new Error('Invalid R2 configuration');
    }
    this.config = { ...config };
    this.bucket = config.bucket;
  }

  private async request(method: 'PUT' | 'GET' | 'DELETE', key: string, body?: Uint8Array, mime?: string): Promise<Uint8Array> {
    assertSafeObjectKey(key);
    const url = new URL(`https://${this.config.accountId}.r2.cloudflarestorage.com/` +
      `${this.bucket}/${key.split('/').map(encodeS3Component).join('/')}`);
    const headers = signS3Request({
      ...this.config, method, url, body, headers: mime ? { 'content-type': mime } : undefined,
    });
    const response = await safeFetch(url, {
      method, headers, body: body === undefined ? undefined : new Uint8Array(body),
      signal: AbortSignal.timeout(10_000), redirect: 'error',
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`Object store ${method} failed (${response.status})`);
    }
    if (method === 'GET') return new Uint8Array(await response.arrayBuffer());
    await response.body?.cancel();
    return new Uint8Array();
  }

  async put(key: string, body: Uint8Array, mime: string): Promise<void> {
    await this.request('PUT', key, body, mime);
  }

  async get(key: string): Promise<Uint8Array> {
    return this.request('GET', key);
  }

  async delete(key: string): Promise<void> {
    await this.request('DELETE', key);
  }
}
