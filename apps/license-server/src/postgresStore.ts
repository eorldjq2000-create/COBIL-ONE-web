import type {
  AdminOperatorRecord,
  AuditLogRecord,
  CodeStatus,
  LicenseCodeRecord,
  LicensePlan,
  LicenseStatus,
  OperatorStatus,
  ReleaseManifestRecord,
  SalesChannel,
  SeatTransferRecord,
  UserLicenseRecord,
} from './types.js';
import type { LicenseStore } from './store.js';

export interface PgQueryResult<R = Record<string, unknown>> {
  rows: R[];
}

export interface PgPoolLike {
  query<R = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<PgQueryResult<R>>;
}

function toMs(val: unknown): number {
  if (val instanceof Date) return val.getTime();
  if (typeof val === 'number') return val;
  if (typeof val === 'string') return Date.parse(val);
  throw new Error('Invalid timestamp value');
}

function toMsOrNull(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  return toMs(val);
}

function toIso(val: unknown): string {
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'string') return new Date(val).toISOString();
  if (typeof val === 'number') return new Date(val).toISOString();
  throw new Error('Invalid date value');
}

function toIsoOrNull(val: number | null): string | null {
  return val === null || val === undefined ? null : new Date(val).toISOString();
}

function mapCodeRow(row: Record<string, unknown>): LicenseCodeRecord {
  return {
    id: String(row.id),
    codeHash: String(row.code_hash),
    codePrefix: String(row.code_prefix),
    batchId: String(row.batch_id),
    salesChannel: row.sales_channel as SalesChannel,
    externalOrderId: row.external_order_id === null ? null : String(row.external_order_id),
    memo: row.memo === null ? null : String(row.memo),
    status: row.status as CodeStatus,
    durationDays: Number(row.duration_days),
    purchasedAt: toMs(row.purchased_at),
    activatedAt: toMsOrNull(row.activated_at),
    expiresAt: toMsOrNull(row.expires_at),
    activatedUserId: row.activated_user_id === null ? null : String(row.activated_user_id),
    createdAt: toMs(row.created_at),
  };
}

function mapUserLicenseRow(row: Record<string, unknown>): UserLicenseRecord {
  return {
    userId: String(row.user_id),
    companyHint: row.company_hint === null ? null : String(row.company_hint),
    plan: row.plan as LicensePlan,
    expiresAt: toMs(row.expires_at),
    activeSessionVersion: Number(row.active_session_version),
    activeDeviceFingerprint:
      row.active_device_fingerprint === null ? null : String(row.active_device_fingerprint),
    lastSeenAt: toMsOrNull(row.last_seen_at),
    lastIp: row.last_ip === null ? null : String(row.last_ip),
    lastSalesChannel: row.last_sales_channel === null ? null : (row.last_sales_channel as SalesChannel),
    status: row.status as LicenseStatus,
  };
}

function mapSeatTransferRow(row: Record<string, unknown>): SeatTransferRecord {
  return {
    id: String(row.id),
    companyHint: row.company_hint === null ? null : String(row.company_hint),
    fromUserId: String(row.from_user_id),
    toUserId: String(row.to_user_id),
    transferredDays: Number(row.transferred_days),
    transferredAt: toMs(row.transferred_at),
    reason: String(row.reason),
    operatorId: String(row.operator_id),
  };
}

function mapOperatorRow(row: Record<string, unknown>): AdminOperatorRecord {
  return {
    operatorId: String(row.operator_id),
    otpSecretEnc: String(row.otp_secret_enc),
    otpFailCount: Number(row.otp_fail_count),
    otpLockedUntil: toMsOrNull(row.otp_locked_until),
    lastUsedOtpStep:
      row.last_used_otp_step === null || row.last_used_otp_step === undefined
        ? null
        : Number(row.last_used_otp_step),
    status: row.status as OperatorStatus,
    recoveryCodeHash: String(row.recovery_code_hash),
    sessionVersion: row.session_version !== undefined ? Number(row.session_version) : 1,
  };
}

function mapAuditRow(row: Record<string, unknown>): AuditLogRecord {
  const detail =
    typeof row.detail_json === 'string'
      ? (JSON.parse(row.detail_json) as Record<string, unknown>)
      : ((row.detail_json as Record<string, unknown>) ?? {});
  return {
    id: String(row.id),
    operatorId: String(row.operator_id),
    action: String(row.action),
    targetId: row.target_id === null ? null : String(row.target_id),
    detailJson: detail,
    createdAt: toMs(row.created_at),
  };
}

function mapManifestRow(row: Record<string, unknown>): ReleaseManifestRecord {
  return {
    version: String(row.version),
    channel: String(row.channel),
    sha256: String(row.sha256),
    downloadUrl: String(row.download_url),
    releaseNotes: String(row.release_notes ?? ''),
    publishedAt: toIso(row.published_at),
  };
}

const CODE_COLS = `id, code_hash, code_prefix, batch_id, sales_channel, external_order_id, memo,
  status, duration_days, purchased_at, activated_at, expires_at, activated_user_id, created_at`;

const USER_COLS = `user_id, company_hint, plan, expires_at, active_session_version,
  active_device_fingerprint, last_seen_at, last_ip, last_sales_channel, status`;

export class PostgresLicenseStore implements LicenseStore {
  constructor(private readonly pool: PgPoolLike) {}

  async withLock<T>(fn: () => Promise<T>): Promise<T> {
    await this.pool.query('BEGIN');
    try {
      await this.pool.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['cobil-license-lock']);
      const result = await fn();
      await this.pool.query('COMMIT');
      return result;
    } catch (err) {
      await this.pool.query('ROLLBACK');
      throw err;
    }
  }

  async insertCodes(codes: LicenseCodeRecord[]): Promise<void> {
    for (const c of codes) {
      await this.pool.query(
        `INSERT INTO license_codes
         (id, code_hash, code_prefix, batch_id, sales_channel, external_order_id, memo,
          status, duration_days, purchased_at, activated_at, expires_at, activated_user_id, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
        [
          c.id,
          c.codeHash,
          c.codePrefix,
          c.batchId,
          c.salesChannel,
          c.externalOrderId,
          c.memo,
          c.status,
          c.durationDays,
          new Date(c.purchasedAt).toISOString(),
          toIsoOrNull(c.activatedAt),
          toIsoOrNull(c.expiresAt),
          c.activatedUserId,
          new Date(c.createdAt).toISOString(),
        ],
      );
    }
  }

  async findCodeByHash(codeHash: string): Promise<LicenseCodeRecord | null> {
    const res = await this.pool.query(
      `SELECT ${CODE_COLS} FROM license_codes WHERE code_hash = $1 LIMIT 1`,
      [codeHash],
    );
    return res.rows[0] ? mapCodeRow(res.rows[0]) : null;
  }

  async updateCode(record: LicenseCodeRecord): Promise<void> {
    await this.pool.query(
      `UPDATE license_codes
       SET code_prefix = $2, batch_id = $3, sales_channel = $4, external_order_id = $5,
           memo = $6, status = $7, duration_days = $8, purchased_at = $9,
           activated_at = $10, expires_at = $11, activated_user_id = $12
       WHERE code_hash = $1`,
      [
        record.codeHash,
        record.codePrefix,
        record.batchId,
        record.salesChannel,
        record.externalOrderId,
        record.memo,
        record.status,
        record.durationDays,
        new Date(record.purchasedAt).toISOString(),
        toIsoOrNull(record.activatedAt),
        toIsoOrNull(record.expiresAt),
        record.activatedUserId,
      ],
    );
  }

  async listCodes(filter?: { salesChannel?: SalesChannel; externalOrderId?: string }): Promise<LicenseCodeRecord[]> {
    const where: string[] = [];
    const params: unknown[] = [];
    if (filter?.salesChannel) {
      params.push(filter.salesChannel);
      where.push(`sales_channel = $${params.length}`);
    }
    if (filter?.externalOrderId) {
      params.push(filter.externalOrderId);
      where.push(`external_order_id = $${params.length}`);
    }
    const clause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const res = await this.pool.query(
      `SELECT ${CODE_COLS} FROM license_codes ${clause} ORDER BY created_at DESC`,
      params,
    );
    return res.rows.map(mapCodeRow);
  }

  async getUserLicense(userId: string): Promise<UserLicenseRecord | null> {
    const res = await this.pool.query(
      `SELECT ${USER_COLS} FROM user_licenses WHERE user_id = $1 LIMIT 1`,
      [userId],
    );
    return res.rows[0] ? mapUserLicenseRow(res.rows[0]) : null;
  }

  async upsertUserLicense(record: UserLicenseRecord): Promise<void> {
    await this.pool.query(
      `INSERT INTO user_licenses
       (user_id, company_hint, plan, expires_at, active_session_version,
        active_device_fingerprint, last_seen_at, last_ip, last_sales_channel, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       ON CONFLICT (user_id) DO UPDATE SET
         company_hint = EXCLUDED.company_hint,
         plan = EXCLUDED.plan,
         expires_at = EXCLUDED.expires_at,
         active_session_version = EXCLUDED.active_session_version,
         active_device_fingerprint = EXCLUDED.active_device_fingerprint,
         last_seen_at = EXCLUDED.last_seen_at,
         last_ip = EXCLUDED.last_ip,
         last_sales_channel = EXCLUDED.last_sales_channel,
         status = EXCLUDED.status`,
      [
        record.userId,
        record.companyHint,
        record.plan,
        new Date(record.expiresAt).toISOString(),
        record.activeSessionVersion,
        record.activeDeviceFingerprint,
        toIsoOrNull(record.lastSeenAt),
        record.lastIp,
        record.lastSalesChannel,
        record.status,
      ],
    );
  }

  async listUserLicenses(filter?: {
    salesChannel?: SalesChannel;
    userId?: string;
    companyHint?: string;
  }): Promise<UserLicenseRecord[]> {
    const where: string[] = [];
    const params: unknown[] = [];
    if (filter?.salesChannel) {
      params.push(filter.salesChannel);
      where.push(`last_sales_channel = $${params.length}`);
    }
    if (filter?.userId) {
      params.push(filter.userId);
      where.push(`user_id = $${params.length}`);
    }
    if (filter?.companyHint) {
      params.push(filter.companyHint);
      where.push(`company_hint = $${params.length}`);
    }
    const clause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const res = await this.pool.query(
      `SELECT ${USER_COLS} FROM user_licenses ${clause} ORDER BY expires_at DESC`,
      params,
    );
    return res.rows.map(mapUserLicenseRow);
  }

  async insertSeatTransfer(record: SeatTransferRecord): Promise<void> {
    await this.pool.query(
      `INSERT INTO seat_transfers
       (id, company_hint, from_user_id, to_user_id, transferred_days, transferred_at, reason, operator_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        record.id,
        record.companyHint,
        record.fromUserId,
        record.toUserId,
        record.transferredDays,
        new Date(record.transferredAt).toISOString(),
        record.reason,
        record.operatorId,
      ],
    );
  }

  async listSeatTransfers(userId?: string): Promise<SeatTransferRecord[]> {
    const params = userId ? [userId] : [];
    const clause = userId ? 'WHERE from_user_id = $1 OR to_user_id = $1' : '';
    const res = await this.pool.query(
      `SELECT id, company_hint, from_user_id, to_user_id, transferred_days, transferred_at, reason, operator_id
       FROM seat_transfers ${clause} ORDER BY transferred_at DESC`,
      params,
    );
    return res.rows.map(mapSeatTransferRow);
  }

  async getOperator(operatorId: string): Promise<AdminOperatorRecord | null> {
    const res = await this.pool.query(
      `SELECT operator_id, otp_secret_enc, otp_fail_count, otp_locked_until,
              last_used_otp_step, status, recovery_code_hash
       FROM admin_operators WHERE operator_id = $1 LIMIT 1`,
      [operatorId],
    );
    return res.rows[0] ? mapOperatorRow(res.rows[0]) : null;
  }

  async upsertOperator(record: AdminOperatorRecord): Promise<void> {
    await this.pool.query(
      `INSERT INTO admin_operators
       (operator_id, otp_secret_enc, otp_fail_count, otp_locked_until,
        last_used_otp_step, status, recovery_code_hash)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (operator_id) DO UPDATE SET
         otp_secret_enc = EXCLUDED.otp_secret_enc,
         otp_fail_count = EXCLUDED.otp_fail_count,
         otp_locked_until = EXCLUDED.otp_locked_until,
         last_used_otp_step = EXCLUDED.last_used_otp_step,
         status = EXCLUDED.status,
         recovery_code_hash = EXCLUDED.recovery_code_hash`,
      [
        record.operatorId,
        record.otpSecretEnc,
        record.otpFailCount,
        toIsoOrNull(record.otpLockedUntil),
        record.lastUsedOtpStep,
        record.status,
        record.recoveryCodeHash,
      ],
    );
  }

  async revokeOperatorSessions(operatorId: string): Promise<number> {
    const res = await this.pool.query<{ session_version: number }>(
      `UPDATE admin_operators SET status = 'SUSPENDED' WHERE operator_id = $1 RETURNING 1 AS session_version`,
      [operatorId],
    );
    return res.rows.length;
  }

  async insertAuditLog(record: AuditLogRecord): Promise<void> {
    await this.pool.query(
      `INSERT INTO operator_audit_log (id, operator_id, action, target_id, detail_json, created_at)
       VALUES ($1,$2,$3,$4,$5::jsonb,$6)`,
      [
        record.id,
        record.operatorId,
        record.action,
        record.targetId,
        JSON.stringify(record.detailJson),
        new Date(record.createdAt).toISOString(),
      ],
    );
  }

  async listAuditLogs(operatorId?: string): Promise<AuditLogRecord[]> {
    const params = operatorId ? [operatorId] : [];
    const clause = operatorId ? 'WHERE operator_id = $1' : '';
    const res = await this.pool.query(
      `SELECT id, operator_id, action, target_id, detail_json, created_at
       FROM operator_audit_log ${clause} ORDER BY created_at DESC`,
      params,
    );
    return res.rows.map(mapAuditRow);
  }

  async getLatestManifest(channel = 'stable'): Promise<ReleaseManifestRecord | null> {
    const res = await this.pool.query(
      `SELECT version, channel, sha256, download_url, release_notes, published_at
       FROM release_manifests WHERE channel = $1 ORDER BY published_at DESC LIMIT 1`,
      [channel],
    );
    return res.rows[0] ? mapManifestRow(res.rows[0]) : null;
  }

  async upsertManifest(record: ReleaseManifestRecord): Promise<void> {
    await this.pool.query(
      `INSERT INTO release_manifests
       (version, channel, sha256, download_url, release_notes, published_at)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (channel, version) DO UPDATE SET
         sha256 = EXCLUDED.sha256,
         download_url = EXCLUDED.download_url,
         release_notes = EXCLUDED.release_notes,
         published_at = EXCLUDED.published_at`,
      [
        record.version,
        record.channel,
        record.sha256,
        record.downloadUrl,
        record.releaseNotes,
        toIso(record.publishedAt),
      ],
    );
  }
}
