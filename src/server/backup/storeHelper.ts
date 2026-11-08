import type { ObjectStore } from '../storage/objectStore';
import { LocalDiskObjectStore } from '../storage/localDisk';
import { getObjectStore } from '../storage/objectStore';

export function resolveStore(customDir?: string): ObjectStore {
  if (customDir) {
    return new LocalDiskObjectStore(customDir);
  }
  return getObjectStore();
}
