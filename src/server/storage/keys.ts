import { posix, win32 } from 'node:path';

export function assertSafeObjectKey(key: string): void {
  if (typeof key !== 'string' || !key || key.includes('..') || key.includes('\\') ||
    key.includes('\0') || key.split('/').includes('.') ||
    posix.isAbsolute(key) || win32.isAbsolute(key) || /^[a-z]:/i.test(key)) {
    throw new Error('Invalid object key');
  }
}

export function encodeS3Component(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (char) =>
    `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
}
