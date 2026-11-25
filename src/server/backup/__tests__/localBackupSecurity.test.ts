import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, mkdir, rm, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomBytes, randomUUID } from 'node:crypto';
import { isAllowedBackupHost, validateRestoreDatabaseUrl, pgEnvironment } from '../pgConnection';
import { assertBackupObjectKeyOwnership, runRestoreDrill } from '../restoreService';
import { BACKUP_TARGET_TYPES, validateLocalBackupSettings, verifyBackupTargetSafety } from '../localBackupConfig';

describe('local backup security: pgConnection SSRF & restoreService ownership & localBackupConfig', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  describe('pgConnection host allowlist', () => {
    it('allows localhost and loopback addresses by default', () => {
      expect(isAllowedBackupHost('localhost')).toBe(true);
      expect(isAllowedBackupHost('127.0.0.1')).toBe(true);
      expect(isAllowedBackupHost('::1')).toBe(true);
      expect(() => validateRestoreDatabaseUrl('postgres://postgres@localhost:5432/cobil_restore_drill_01')).not.toThrow();
      expect(() => pgEnvironment('postgres://postgres@127.0.0.1:5432/cobil')).not.toThrow();
    });

    it('rejects external, metadata, wildcard, and private network hosts', () => {
      const blocked = [
        'postgres://postgres@169.254.169.254:5432/postgres',
        'postgres://postgres@metadata.google.internal:5432/postgres',
        'postgres://postgres@0.0.0.0:5432/postgres',
        'postgres://postgres@10.0.0.12:5432/postgres',
        'postgres://postgres@192.168.1.10:5432/postgres',
        'postgres://postgres@evil.example.com:5432/postgres',
      ];
      for (const url of blocked) {
        expect(() => validateRestoreDatabaseUrl(url)).toThrow();
        expect(() => pgEnvironment(url)).toThrow();
      }
    });

    it('allows explicit BACKUP_ALLOWED_RESTORE_HOSTS entries but ignores wildcard *', () => {
      vi.stubEnv('BACKUP_ALLOWED_RESTORE_HOSTS', 'restore-sandbox.internal, *, 10.20.30.40');
      expect(isAllowedBackupHost('restore-sandbox.internal')).toBe(true);
      expect(isAllowedBackupHost('10.20.30.40')).toBe(true);
      expect(isAllowedBackupHost('anything-else.example.com')).toBe(false);
      expect(() => validateRestoreDatabaseUrl('postgres://postgres@restore-sandbox.internal:5432/cobil')).not.toThrow();
      expect(() => validateRestoreDatabaseUrl('postgres://postgres@evil.com:5432/cobil')).toThrow();
    });
  });

  describe('restoreService pre-execution company prefix ownership check', () => {
    it('rejects mismatched company prefix before reading manifest or executing pg_restore', async () => {
      const companyA = randomUUID();
      const companyB = randomUUID();
      const foreignKey = `backups/${companyB}/2026/11/2026-11-24T12-00-00_${randomUUID()}.pgdump.enc`;
      const legacyKey = `backups/2026/11/2026-11-24T12-00-00_${randomUUID()}.pgdump.enc`;

      expect(() => assertBackupObjectKeyOwnership(foreignKey, companyA)).toThrow();
      expect(() => assertBackupObjectKeyOwnership(legacyKey, companyA)).toThrow();
      expect(() => assertBackupObjectKeyOwnership(`backups/${companyA}/../${companyB}/a.pgdump.enc`, companyA)).toThrow();
      expect(() => assertBackupObjectKeyOwnership(`backups/${companyA}/2026/11/a.pgdump.enc`, companyA)).not.toThrow();

      await expect(runRestoreDrill({
        companyId: companyA,
        objectKey: foreignKey,
        targetDatabaseUrl: 'postgres://postgres@localhost:5432/postgres',
        storageDir: join(tmpdir(), 'nonexistent-dir-should-not-be-read'),
        encryptionKey: randomBytes(32).toString('base64'),
      })).rejects.toThrow(/company|ownership|belong/i);
    });

    it('rejects non-allowlisted targetDatabaseUrl before reading manifest', async () => {
      const companyA = randomUUID();
      const validKey = `backups/${companyA}/2026/11/2026-11-24T12-00-00_${randomUUID()}.pgdump.enc`;

      await expect(runRestoreDrill({
        companyId: companyA,
        objectKey: validKey,
        targetDatabaseUrl: 'postgres://postgres@169.254.169.254:5432/postgres',
        storageDir: join(tmpdir(), 'nonexistent-dir-should-not-be-read'),
        encryptionKey: randomBytes(32).toString('base64'),
      })).rejects.toThrow(/host|allowed/i);
    });
  });

  describe('localBackupConfig validation', () => {
    it('supports LOCAL_DIR, EXTERNAL_DRIVE, NAS, GOOGLE_DRIVE targets', () => {
      expect(BACKUP_TARGET_TYPES).toEqual(['LOCAL_DIR', 'EXTERNAL_DRIVE', 'NAS', 'GOOGLE_DRIVE']);

      expect(validateLocalBackupSettings({
        target_type: 'LOCAL_DIR', directory_path: join(tmpdir(), 'cobil-backups'),
        schedule_time: '03:00', retention_days: 30, enabled: true,
      }).target_type).toBe('LOCAL_DIR');

      expect(validateLocalBackupSettings({
        target_type: 'EXTERNAL_DRIVE', directory_path: join(tmpdir(), 'ext-drive', 'cobil'),
        schedule_time: '23:59', retention_days: 90, enabled: true,
      }).target_type).toBe('EXTERNAL_DRIVE');

      expect(validateLocalBackupSettings({
        target_type: 'NAS', directory_path: '\\\\nas-server\\cobil-backups\\prod',
        schedule_time: '00:00', retention_days: 365, enabled: true,
      }).target_type).toBe('NAS');

      expect(validateLocalBackupSettings({
        target_type: 'GOOGLE_DRIVE', google_drive_folder_id: '1AbC_dEfGhIjKlMnOpQrStUvWxYz',
        schedule_time: '04:30', retention_days: 30, enabled: true,
      }).target_type).toBe('GOOGLE_DRIVE');
    });

    it('rejects path traversal, relative paths, system paths, invalid times, and out-of-bounds retention', () => {
      const badPaths = [`${tmpdir()}/../etc/passwd`, './relative/backups', '/etc/cobil-backups', '\\\\attacker.example.com\\share'];
      for (const directory_path of badPaths) {
        expect(() => validateLocalBackupSettings({
          target_type: 'LOCAL_DIR', directory_path, schedule_time: '03:00', retention_days: 30,
        })).toThrow();
      }

      for (const schedule_time of ['24:00', '3:00', '12:60', 'invalid']) {
        expect(() => validateLocalBackupSettings({
          target_type: 'LOCAL_DIR', directory_path: join(tmpdir(), 'cobil-backups'), schedule_time, retention_days: 30,
        })).toThrow();
      }

      for (const retention_days of [0, -1, 3651, 10.5]) {
        expect(() => validateLocalBackupSettings({
          target_type: 'LOCAL_DIR', directory_path: join(tmpdir(), 'cobil-backups'), schedule_time: '03:00', retention_days,
        })).toThrow();
      }
    });

    it('rejects symlink directories via verifyBackupTargetSafety', async () => {
      const root = await mkdtemp(join(tmpdir(), 'cobil-cfg-sym-'));
      try {
        const realDir = join(root, 'real-target');
        const linkDir = join(root, 'sym-target');
        await mkdir(realDir, { recursive: true });
        await symlink(realDir, linkDir, process.platform === 'win32' ? 'junction' : 'dir');

        await expect(verifyBackupTargetSafety({
          target_type: 'LOCAL_DIR', directory_path: linkDir, schedule_time: '03:00', retention_days: 30, enabled: true,
        })).rejects.toThrow(/symlink/i);

        await expect(verifyBackupTargetSafety({
          target_type: 'LOCAL_DIR', directory_path: realDir, schedule_time: '03:00', retention_days: 30, enabled: true,
        })).resolves.toBeDefined();
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    });
  });
});
