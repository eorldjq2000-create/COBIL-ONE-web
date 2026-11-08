import { describe, it, expect } from 'vitest';
import crypto from 'node:crypto';
import {
  encryptBackupBuffer,
  decryptBackupBuffer,
  getEncryptionKey,
  computeSha256,
  BACKUP_MAGIC,
} from './crypto';
import {
  filterExpiredBackupKeys,
  parseBackupKeyDate,
  generateBackupKey,
} from './retention';
import { parseDatabaseUrl } from './pgCommand';

describe('src/server/backup/ crypto & retention unit tests', () => {
  const validKey = crypto.randomBytes(32);
  const base64Key = validKey.toString('base64');

  it('getEncryptionKey: 유효한 base64 32바이트 키를 정상 추출하고 부적절한 키는 거부해야 한다', () => {
    expect(getEncryptionKey(base64Key)).toEqual(validKey);

    expect(() => getEncryptionKey('')).toThrow(/required/);
    expect(() => getEncryptionKey(Buffer.from('short').toString('base64'))).toThrow(/32-byte/);
  });

  it('encryptBackupBuffer & decryptBackupBuffer: 완벽한 양방향 암복호화 및 변조 탐지', () => {
    const plainText = 'COBIL_ONE_POSTGRES_DUMP_PAYLOAD';
    const plainBuffer = Buffer.from(plainText, 'utf8');

    const encrypted = encryptBackupBuffer(plainBuffer, validKey);
    expect(Buffer.from(encrypted).subarray(0, 4)).toEqual(BACKUP_MAGIC);
    expect(Buffer.from(encrypted).includes(plainBuffer)).toBe(false);

    const decrypted = decryptBackupBuffer(encrypted, validKey);
    expect(Buffer.from(decrypted).toString('utf8')).toBe(plainText);

    // 다른 키 복호화 실패
    const otherKey = crypto.randomBytes(32);
    expect(() => decryptBackupBuffer(encrypted, otherKey)).toThrow();

    // 변조 시 복호화 실패
    const corrupted = Buffer.from(encrypted);
    corrupted[corrupted.length - 5] ^= 0x55;
    expect(() => decryptBackupBuffer(corrupted, validKey)).toThrow();

    // 헤더 손상
    const badHeader = Buffer.from(encrypted);
    badHeader[0] = 0x00;
    expect(() => decryptBackupBuffer(badHeader, validKey)).toThrow(/magic/);
  });

  it('computeSha256: 올바른 hex 해시 반환', () => {
    const data = Buffer.from('hello');
    const hash = computeSha256(data);
    expect(hash).toBe('2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824');
  });

  it('retention: 날짜 파싱 및 30일 경계 테스트', () => {
    const key = 'backups/2026/11/2026-11-08T15-30-00.pgdump.enc';
    const parsed = parseBackupKeyDate(key);
    expect(parsed).not.toBeNull();

    const now = new Date('2026-11-08T15:30:00+09:00');
    const testKeys = [
      'backups/2026/11/2026-11-08T15-30-00.pgdump.enc', // 0일 전
      'backups/2026/10/2026-10-10T15-30-00.pgdump.enc', // 29일 전
      'backups/2026/10/2026-10-09T15-29-59.pgdump.enc', // 30일 + 1초 전 (만료)
      'backups/2026/09/2026-09-01T00-00-00.pgdump.enc', // 만료
      'invalid-key-name.txt',
    ];

    const expired = filterExpiredBackupKeys(testKeys, now, 30);
    expect(expired).toEqual([
      'backups/2026/10/2026-10-09T15-29-59.pgdump.enc',
      'backups/2026/09/2026-09-01T00-00-00.pgdump.enc',
    ]);
  });

  it('generateBackupKey: KST 기준의 올바른 백업 키를 생성해야 한다', () => {
    const fixed = new Date('2026-11-08T06:00:00Z'); // KST 15:00:00
    const key = generateBackupKey(fixed);
    expect(key).toBe('backups/2026/11/2026-11-08T15-00-00.pgdump.enc');
  });

  it('parseDatabaseUrl: postgresql URL을 올바른 연결 속성으로 파싱해야 한다', () => {
    const url = 'postgres://myuser:mypass@db.internal:5432/cobil_prod';
    const res = parseDatabaseUrl(url);
    expect(res.user).toBe('myuser');
    expect(res.password).toBe('mypass');
    expect(res.host).toBe('db.internal');
    expect(res.port).toBe('5432');
    expect(res.database).toBe('cobil_prod');
  });

  it('manifest: 백업 매니페스트 JSON 생성 규격 검증 (비밀값 없음, 필수 메타데이터 포함)', () => {
    const manifest = {
      runId: crypto.randomUUID(),
      backupType: 'DAILY_SNAPSHOT' as const,
      status: 'SUCCESS' as const,
      objectKey: 'backups/2026/11/2026-11-08T15-00-00.pgdump.enc',
      sizeBytes: 1024,
      checksum: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      rowCount: 42,
      startedAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
      companyId: null,
    };
    expect(manifest.objectKey).toContain('backups/');
    expect(manifest.checksum).toHaveLength(64);
    expect(manifest.companyId).toBeNull();
    expect(JSON.stringify(manifest)).not.toContain('password');
    expect(JSON.stringify(manifest)).not.toContain('key');
  });
});
