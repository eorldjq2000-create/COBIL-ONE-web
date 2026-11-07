import { Client } from 'pg';
import crypto from 'node:crypto';
import { migrate } from '../../../scripts/db/migrate.mjs';
import { seedTestData, type SeedData } from './seed';
import { adminConfig, createTestToken, makeReq, setupAuthEnv } from './pgr3_0_fixture';
import { setPool, closePool } from '../../../src/server/db/pool';

export { makeReq };

export interface LedgerEnv {
  database: string;
  admin: Client;
  seed: SeedData;
  tokenA: string;
  tokenNoPerm: string;
  tokenB: string;
  taxUnitBId: string;
  accounts: {
    cashId: string;
    arId: string;
    revId: string;
    vatId: string;
    equityId: string;
    salaryId: string;
    bCashId: string;
    bEquityId: string;
  };
}

export interface JournalLineInput {
  accountId: string;
  debit: bigint | number | string;
  credit: bigint | number | string;
  memo?: string;
}

export interface JournalEntryInput {
  companyId?: string;
  postingDate: string;
  status?: 'DRAFT' | 'POSTED';
  description?: string;
  taxUnitId?: string;
  lines: JournalLineInput[];
}

export async function createLedgerEnv(): Promise<LedgerEnv> {
  await setupAuthEnv();
  const database = `cobil_pgtest_ledger_${crypto.randomBytes(6).toString('hex')}`;
  const manager = new Client({ ...adminConfig, database: 'postgres' });
  await manager.connect();
  try {
    await manager.query(`CREATE DATABASE ${database}`);
  } finally {
    await manager.end();
  }
  const admin = new Client({ ...adminConfig, database });
  try {
    await migrate({ database, pgConfig: adminConfig });
    await admin.connect();
    const seed = await seedTestData(admin);

    const taxUnitBId = crypto.randomUUID();
    await admin.query(`
      INSERT INTO app.tax_unit (id, company_id, code, name, business_number)
      VALUES ($1, $2, 'TAX_B', 'B사사업장', '999-88-77777')
    `, [taxUnitBId, seed.companyBId]);

    const fyBId = crypto.randomUUID();
    await admin.query(`
      INSERT INTO app.fiscal_year (id, company_id, year_code, starts_on, ends_on, status)
      VALUES ($1, $2, 'FY_B_ALL', '2020-01-01', '2030-12-31', 'OPEN')
    `, [fyBId, seed.companyBId]);
    await admin.query(`
      INSERT INTO app.accounting_period (id, company_id, fiscal_year_id, period_no, starts_on, ends_on, status)
      VALUES ($1, $2, $3, 1, '2020-01-01', '2030-12-31', 'OPEN')
    `, [crypto.randomUUID(), seed.companyBId, fyBId]);

    const cashId = crypto.randomUUID();
    const equityId = crypto.randomUUID();
    const salaryId = crypto.randomUUID();
    const bCashId = crypto.randomUUID();
    const bEquityId = crypto.randomUUID();

    await admin.query(`
      INSERT INTO app.account (id, company_id, code, name, account_type, normal_side, valid_from) VALUES
      ($1, $2, '101', '현금', 'ASSET', 'DEBIT', '2020-01-01'),
      ($3, $2, '331', '자본금', 'EQUITY', 'CREDIT', '2020-01-01'),
      ($4, $2, '801', '급여', 'EXPENSE', 'DEBIT', '2020-01-01'),
      ($5, $6, '101', 'B현금', 'ASSET', 'DEBIT', '2020-01-01'),
      ($7, $6, '331', 'B자본금', 'EQUITY', 'CREDIT', '2020-01-01')
    `, [cashId, seed.companyAId, equityId, salaryId, bCashId, seed.companyBId, bEquityId]);

    setPool({ database });
    return {
      database,
      admin,
      seed,
      tokenA: await createTestToken(seed.userAId),
      tokenNoPerm: await createTestToken(seed.userNoPermId),
      tokenB: await createTestToken(seed.userBId),
      taxUnitBId,
      accounts: {
        cashId,
        arId: seed.arAccountId,
        revId: seed.revAccountId,
        vatId: seed.vatAccountId,
        equityId,
        salaryId,
        bCashId,
        bEquityId,
      },
    };
  } catch (error) {
    await admin.end();
    await dropDatabase(database);
    throw error;
  }
}

async function dropDatabase(database: string) {
  if (!/^cobil_pgtest_ledger_[a-f0-9]{12}$/.test(database)) throw new Error('Invalid test database');
  const manager = new Client({ ...adminConfig, database: 'postgres' });
  await manager.connect();
  try {
    await manager.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
  } finally {
    await manager.end();
  }
}

export async function destroyLedgerEnv(env?: LedgerEnv) {
  await closePool();
  if (env) {
    await env.admin.end();
    await dropDatabase(env.database);
  }
}

export async function insertEntry(env: LedgerEnv, input: JournalEntryInput): Promise<string> {
  const companyId = input.companyId || env.seed.companyAId;
  const entryId = crypto.randomUUID();
  const docNo = `JE-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const finalStatus = input.status || 'POSTED';
  const desc = input.description || '테스트 전표';
  const taxUnitId = input.taxUnitId || (companyId === env.seed.companyBId ? env.taxUnitBId : env.seed.taxUnitAId);

  await env.admin.query('BEGIN');
  try {
    await env.admin.query(`
      INSERT INTO app.journal_entry (
        id, company_id, document_no, posting_date, description, status,
        tax_unit_id, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, 'DRAFT', $6, $7)
    `, [entryId, companyId, docNo, input.postingDate, desc, taxUnitId, `idem-${crypto.randomUUID()}`]);

    let lineNo = 1;
    for (const line of input.lines) {
      const debit = BigInt(line.debit);
      const credit = BigInt(line.credit);
      await env.admin.query(`
        INSERT INTO app.journal_line (
          id, company_id, journal_entry_id, line_no, account_id,
          base_debit_amount, base_credit_amount, memo
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      `, [crypto.randomUUID(), companyId, entryId, lineNo++, line.accountId, debit, credit, line.memo || null]);
    }

    if (finalStatus === 'POSTED') {
      await env.admin.query(`
        UPDATE app.journal_entry
        SET status = 'POSTED', posted_at = clock_timestamp()
        WHERE id = $1
      `, [entryId]);
    }

    await env.admin.query('COMMIT');
    return entryId;
  } catch (err) {
    await env.admin.query('ROLLBACK');
    throw err;
  }
}
