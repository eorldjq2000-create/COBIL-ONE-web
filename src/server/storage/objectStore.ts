import { LocalDiskObjectStore } from './localDisk';
import { R2ObjectStore } from './r2';

export interface ObjectStore {
  readonly bucket: string;
  put(key: string, body: Uint8Array, mime: string): Promise<void>;
  get(key: string): Promise<Uint8Array>;
  delete(key: string): Promise<void>;
}

export { LocalDiskObjectStore, R2ObjectStore };

function required(name: string): string {
  const value = process.env[name];
  if (!value?.trim()) throw new Error(`Missing object store configuration: ${name}`);
  return value;
}

export function getObjectStore(): ObjectStore {
  switch (process.env.OBJECT_STORE) {
    case 'local':
      return new LocalDiskObjectStore(required('OBJECT_STORE_DIR'));
    case 'r2':
      return new R2ObjectStore({
        accountId: required('R2_ACCOUNT_ID'),
        bucket: required('R2_BUCKET'),
        accessKeyId: required('R2_ACCESS_KEY_ID'),
        secretAccessKey: required('R2_SECRET_ACCESS_KEY'),
      });
    default:
      throw new Error('OBJECT_STORE must be local or r2');
  }
}
