import type {
  AdminOperatorRecord,
  AuditLogRecord,
  LicenseCodeRecord,
  ReleaseManifestRecord,
  SalesChannel,
  SeatTransferRecord,
  UserLicenseRecord,
} from './types.js';

export { PostgresLicenseStore, type PgPoolLike, type PgQueryResult } from './postgresStore.js';

export interface LicenseStore {
  withLock<T>(fn: () => Promise<T>): Promise<T>;
  insertCodes(codes: LicenseCodeRecord[]): Promise<void>;
  findCodeByHash(codeHash: string): Promise<LicenseCodeRecord | null>;
  updateCode(record: LicenseCodeRecord): Promise<void>;
  listCodes(filter?: { salesChannel?: SalesChannel; externalOrderId?: string }): Promise<LicenseCodeRecord[]>;
  getUserLicense(userId: string): Promise<UserLicenseRecord | null>;
  upsertUserLicense(record: UserLicenseRecord): Promise<void>;
  listUserLicenses(filter?: {
    salesChannel?: SalesChannel;
    userId?: string;
    companyHint?: string;
  }): Promise<UserLicenseRecord[]>;
  insertSeatTransfer(record: SeatTransferRecord): Promise<void>;
  listSeatTransfers(userId?: string): Promise<SeatTransferRecord[]>;
  getOperator(operatorId: string): Promise<AdminOperatorRecord | null>;
  upsertOperator(record: AdminOperatorRecord): Promise<void>;
  revokeOperatorSessions(operatorId: string): Promise<number>;
  insertAuditLog(record: AuditLogRecord): Promise<void>;
  listAuditLogs(operatorId?: string): Promise<AuditLogRecord[]>;
  getLatestManifest(channel?: string): Promise<ReleaseManifestRecord | null>;
  upsertManifest(record: ReleaseManifestRecord): Promise<void>;
}

export class InMemoryLicenseStore implements LicenseStore {
  private readonly codesByHash = new Map<string, LicenseCodeRecord>();
  private readonly usersById = new Map<string, UserLicenseRecord>();
  private readonly transfers: SeatTransferRecord[] = [];
  private readonly operators = new Map<string, AdminOperatorRecord>();
  private readonly auditLogs: AuditLogRecord[] = [];
  private readonly manifests = new Map<string, ReleaseManifestRecord>();
  private lockChain: Promise<void> = Promise.resolve();

  async withLock<T>(fn: () => Promise<T>): Promise<T> {
    const prev = this.lockChain;
    let release!: () => void;
    this.lockChain = new Promise<void>((resolve) => {
      release = resolve;
    });
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  async insertCodes(codes: LicenseCodeRecord[]): Promise<void> {
    for (const c of codes) {
      this.codesByHash.set(c.codeHash, { ...c });
    }
  }

  async findCodeByHash(codeHash: string): Promise<LicenseCodeRecord | null> {
    const found = this.codesByHash.get(codeHash);
    return found ? { ...found } : null;
  }

  async updateCode(record: LicenseCodeRecord): Promise<void> {
    this.codesByHash.set(record.codeHash, { ...record });
  }

  async listCodes(filter?: {
    salesChannel?: SalesChannel;
    externalOrderId?: string;
  }): Promise<LicenseCodeRecord[]> {
    const out: LicenseCodeRecord[] = [];
    for (const c of this.codesByHash.values()) {
      if (filter?.salesChannel && c.salesChannel !== filter.salesChannel) continue;
      if (filter?.externalOrderId && c.externalOrderId !== filter.externalOrderId) continue;
      out.push({ ...c });
    }
    return out;
  }

  async getUserLicense(userId: string): Promise<UserLicenseRecord | null> {
    const found = this.usersById.get(userId);
    return found ? { ...found } : null;
  }

  async upsertUserLicense(record: UserLicenseRecord): Promise<void> {
    this.usersById.set(record.userId, { ...record });
  }

  async listUserLicenses(filter?: {
    salesChannel?: SalesChannel;
    userId?: string;
    companyHint?: string;
  }): Promise<UserLicenseRecord[]> {
    const out: UserLicenseRecord[] = [];
    for (const u of this.usersById.values()) {
      if (filter?.salesChannel && u.lastSalesChannel !== filter.salesChannel) continue;
      if (filter?.userId && u.userId !== filter.userId) continue;
      if (filter?.companyHint && u.companyHint !== filter.companyHint) continue;
      out.push({ ...u });
    }
    return out;
  }

  async insertSeatTransfer(record: SeatTransferRecord): Promise<void> {
    this.transfers.push({ ...record });
  }

  async listSeatTransfers(userId?: string): Promise<SeatTransferRecord[]> {
    return this.transfers
      .filter((t) => !userId || t.fromUserId === userId || t.toUserId === userId)
      .map((t) => ({ ...t }));
  }

  async getOperator(operatorId: string): Promise<AdminOperatorRecord | null> {
    const found = this.operators.get(operatorId);
    return found ? { ...found } : null;
  }

  async upsertOperator(record: AdminOperatorRecord): Promise<void> {
    this.operators.set(record.operatorId, { ...record });
  }

  async revokeOperatorSessions(operatorId: string): Promise<number> {
    const op = this.operators.get(operatorId);
    if (!op) return 0;
    op.sessionVersion += 1;
    this.operators.set(operatorId, { ...op });
    return 1;
  }

  async insertAuditLog(record: AuditLogRecord): Promise<void> {
    this.auditLogs.push({ ...record, detailJson: { ...record.detailJson } });
  }

  async listAuditLogs(operatorId?: string): Promise<AuditLogRecord[]> {
    return this.auditLogs
      .filter((l) => !operatorId || l.operatorId === operatorId)
      .map((l) => ({ ...l, detailJson: { ...l.detailJson } }));
  }

  async getLatestManifest(channel = 'stable'): Promise<ReleaseManifestRecord | null> {
    const matching = [...this.manifests.values()].filter((m) => m.channel === channel);
    if (matching.length === 0) return null;
    matching.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
    return { ...matching[0] };
  }

  async upsertManifest(record: ReleaseManifestRecord): Promise<void> {
    this.manifests.set(`${record.channel}:${record.version}`, { ...record });
  }
}
