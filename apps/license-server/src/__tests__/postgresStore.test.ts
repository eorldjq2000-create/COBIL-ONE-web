import { describe, it, expect } from 'vitest';
import type { AddressInfo } from 'node:net';
import { PostgresLicenseStore, type PgPoolLike, type PgQueryResult } from '../postgresStore.js';
import { InMemoryLicenseStore } from '../store.js';
import { generateOfflineSigningKeys } from '../crypto.js';
import { LicenseService } from '../licenseService.js';
import { createLicenseHttpServer } from '../httpServer.js';
import type {
  AdminOperatorRecord,
  AuditLogRecord,
  LicenseCodeRecord,
  ReleaseManifestRecord,
  SeatTransferRecord,
  UserLicenseRecord,
} from '../types.js';

function createMockPool(
  responder: (sql: string, params?: unknown[]) => PgQueryResult<Record<string, unknown>>,
) {
  const calls: Array<{ sql: string; params?: unknown[] }> = [];
  const pool: PgPoolLike = {
    query: (async <R = Record<string, unknown>>(sql: string, params?: unknown[]) => {
      calls.push({ sql, params });
      return responder(sql, params) as PgQueryResult<R>;
    }) as PgPoolLike['query'],
  };
  return { pool, calls };
}

const BASE = Date.UTC(2026, 10, 10, 9, 0, 0);

describe('PostgresLicenseStore', () => {
  it('withLock runs BEGIN, advisory lock, and COMMIT or ROLLBACK on error', async () => {
    const { pool, calls } = createMockPool(() => ({ rows: [] }));
    const store = new PostgresLicenseStore(pool);

    const out = await store.withLock(async () => 'ok');
    expect(out).toBe('ok');
    expect(calls[0].sql).toBe('BEGIN');
    expect(calls[1].sql).toContain('pg_advisory_xact_lock');
    expect(calls[1].params).toEqual(['cobil-license-lock']);
    expect(calls[2].sql).toBe('COMMIT');

    const failPool = createMockPool(() => ({ rows: [] }));
    const failStore = new PostgresLicenseStore(failPool.pool);
    await expect(
      failStore.withLock(async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(failPool.calls.map((c) => c.sql)).toEqual([
      'BEGIN',
      expect.stringContaining('pg_advisory_xact_lock'),
      'ROLLBACK',
    ]);
  });

  it('insertCodes, findCodeByHash, updateCode, and listCodes map snake_case rows', async () => {
    const sampleRow = {
      id: 'c1',
      code_hash: 'hash-1',
      code_prefix: 'CB3Y-AAAA',
      batch_id: 'B1',
      sales_channel: 'SMARTSTORE',
      external_order_id: 'ORD-1',
      memo: 'VIP',
      status: 'UNUSED',
      duration_days: 1095,
      purchased_at: new Date(BASE),
      activated_at: null,
      expires_at: null,
      activated_user_id: null,
      created_at: new Date(BASE).toISOString(),
    };
    const { pool, calls } = createMockPool((sql) => {
      if (sql.includes('FROM license_codes')) return { rows: [sampleRow] };
      return { rows: [] };
    });
    const store = new PostgresLicenseStore(pool);

    const codeRec: LicenseCodeRecord = {
      id: 'c1',
      codeHash: 'hash-1',
      codePrefix: 'CB3Y-AAAA',
      batchId: 'B1',
      salesChannel: 'SMARTSTORE',
      externalOrderId: 'ORD-1',
      memo: 'VIP',
      status: 'UNUSED',
      durationDays: 1095,
      purchasedAt: BASE,
      activatedAt: null,
      expiresAt: null,
      activatedUserId: null,
      createdAt: BASE,
    };
    await store.insertCodes([codeRec]);
    expect(calls[0].sql).toContain('INSERT INTO license_codes');
    expect(calls[0].params).toContain('hash-1');

    const found = await store.findCodeByHash('hash-1');
    expect(found).toEqual(codeRec);
    expect(calls[1].sql).toContain('WHERE code_hash = $1');
    expect(calls[1].params).toEqual(['hash-1']);

    await store.updateCode({
      ...codeRec,
      status: 'ACTIVATED',
      activatedAt: BASE + 1000,
      expiresAt: BASE + 2000,
      activatedUserId: 'u-1',
    });
    expect(calls[2].sql).toContain('UPDATE license_codes');
    expect(calls[2].params).toContain('ACTIVATED');
    expect(calls[2].params).toContain('u-1');

    const listed = await store.listCodes({ salesChannel: 'SMARTSTORE', externalOrderId: 'ORD-1' });
    expect(listed).toHaveLength(1);
    expect(calls[3].sql).toContain('sales_channel = $1');
    expect(calls[3].sql).toContain('external_order_id = $2');
    expect(calls[3].params).toEqual(['SMARTSTORE', 'ORD-1']);
  });

  it('getUserLicense, upsertUserLicense, and listUserLicenses work with filters', async () => {
    const userRow = {
      user_id: 'u-1',
      company_hint: 'COBIL',
      plan: 'LICENSE_3Y',
      expires_at: new Date(BASE + 86_400_000),
      active_session_version: 2,
      active_device_fingerprint: 'fp-1',
      last_seen_at: new Date(BASE).toISOString(),
      last_ip: '192.168.0.10',
      last_sales_channel: 'COUPANG',
      status: 'ACTIVE',
    };
    const { pool, calls } = createMockPool((sql) => {
      if (sql.includes('FROM user_licenses')) return { rows: [userRow] };
      return { rows: [] };
    });
    const store = new PostgresLicenseStore(pool);

    const expected: UserLicenseRecord = {
      userId: 'u-1',
      companyHint: 'COBIL',
      plan: 'LICENSE_3Y',
      expiresAt: BASE + 86_400_000,
      activeSessionVersion: 2,
      activeDeviceFingerprint: 'fp-1',
      lastSeenAt: BASE,
      lastIp: '192.168.0.10',
      lastSalesChannel: 'COUPANG',
      status: 'ACTIVE',
    };

    expect(await store.getUserLicense('u-1')).toEqual(expected);
    await store.upsertUserLicense(expected);
    expect(calls[1].sql).toContain('ON CONFLICT (user_id) DO UPDATE');
    expect(calls[1].params).toContain('u-1');

    const list = await store.listUserLicenses({
      salesChannel: 'COUPANG',
      userId: 'u-1',
      companyHint: 'COBIL',
    });
    expect(list).toEqual([expected]);
    expect(calls[2].params).toEqual(['COUPANG', 'u-1', 'COBIL']);
  });

  it('insertSeatTransfer and listSeatTransfers map transfer rows', async () => {
    const transferRow = {
      id: 't-1',
      company_hint: 'COBIL',
      from_user_id: 'u-old',
      to_user_id: 'u-new',
      transferred_days: 300,
      transferred_at: new Date(BASE),
      reason: 'Resigned',
      operator_id: 'op-1',
    };
    const { pool, calls } = createMockPool((sql) => {
      if (sql.includes('FROM seat_transfers')) return { rows: [transferRow] };
      return { rows: [] };
    });
    const store = new PostgresLicenseStore(pool);
    const rec: SeatTransferRecord = {
      id: 't-1',
      companyHint: 'COBIL',
      fromUserId: 'u-old',
      toUserId: 'u-new',
      transferredDays: 300,
      transferredAt: BASE,
      reason: 'Resigned',
      operatorId: 'op-1',
    };
    await store.insertSeatTransfer(rec);
    expect(calls[0].sql).toContain('INSERT INTO seat_transfers');

    const list = await store.listSeatTransfers('u-new');
    expect(list).toEqual([rec]);
    expect(calls[1].params).toEqual(['u-new']);
  });

  it('getOperator, upsertOperator, revokeOperatorSessions, audit logs, and manifests work', async () => {
    const opRow = {
      operator_id: 'op-1',
      otp_secret_enc: 'SECRET',
      otp_fail_count: 0,
      otp_locked_until: null,
      last_used_otp_step: '59000',
      status: 'ACTIVE',
      recovery_code_hash: 'salt:hash',
    };
    const auditRow = {
      id: 'a-1',
      operator_id: 'op-1',
      action: 'BATCH_CODES',
      target_id: 'B1',
      detail_json: { count: 10 },
      created_at: new Date(BASE),
    };
    const manifestRow = {
      version: '1.2.0',
      channel: 'stable',
      sha256: 'deadbeef',
      download_url: 'https://dl.cobil.local/1.2.0',
      release_notes: 'Init',
      published_at: new Date(BASE),
    };
    const { pool, calls } = createMockPool((sql) => {
      if (sql.includes('FROM admin_operators')) return { rows: [opRow] };
      if (sql.includes('UPDATE admin_operators')) return { rows: [{ session_version: 1 }] };
      if (sql.includes('FROM operator_audit_log')) return { rows: [auditRow] };
      if (sql.includes('FROM release_manifests')) return { rows: [manifestRow] };
      return { rows: [] };
    });
    const store = new PostgresLicenseStore(pool);

    const op: AdminOperatorRecord = {
      operatorId: 'op-1',
      otpSecretEnc: 'SECRET',
      otpFailCount: 0,
      otpLockedUntil: null,
      lastUsedOtpStep: 59000,
      status: 'ACTIVE',
      recoveryCodeHash: 'salt:hash',
      sessionVersion: 1,
    };
    expect(await store.getOperator('op-1')).toEqual(op);
    await store.upsertOperator(op);
    expect(calls[1].sql).toContain('ON CONFLICT (operator_id) DO UPDATE');
    expect(await store.revokeOperatorSessions('op-1')).toBe(1);

    const audit: AuditLogRecord = {
      id: 'a-1',
      operatorId: 'op-1',
      action: 'BATCH_CODES',
      targetId: 'B1',
      detailJson: { count: 10 },
      createdAt: BASE,
    };
    await store.insertAuditLog(audit);
    expect(await store.listAuditLogs('op-1')).toEqual([audit]);

    const manifest: ReleaseManifestRecord = {
      version: '1.2.0',
      channel: 'stable',
      sha256: 'deadbeef',
      downloadUrl: 'https://dl.cobil.local/1.2.0',
      releaseNotes: 'Init',
      publishedAt: new Date(BASE).toISOString(),
    };
    await store.upsertManifest(manifest);
    expect(await store.getLatestManifest('stable')).toEqual(manifest);
  });

  it('returns 404 at GET / and GET /admin after splitting admin console into standalone COBILONE', async () => {
    const keys = await generateOfflineSigningKeys();
    const mem = new InMemoryLicenseStore();
    const server = createLicenseHttpServer({ service: new LicenseService(mem, keys), store: mem });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const addr = server.address() as AddressInfo;
      for (const path of ['/', '/admin']) {
        const res = await fetch(`http://127.0.0.1:${addr.port}${path}`);
        expect(res.status).toBe(404);
      }
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
