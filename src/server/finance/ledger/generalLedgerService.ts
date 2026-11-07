import type { PoolClient } from 'pg';
import { HttpError } from '../../http/errors';
import type {
  GeneralLedgerQuery,
  GeneralLedgerResponse,
  GeneralLedgerRow,
  NormalSide,
} from './types';

interface CursorData {
  lastDate: string;
  lastDocNo: string;
  lastLineId: string;
  runningBalance: string;
}

function encodeCursor(data: CursorData): string {
  return Buffer.from(JSON.stringify(data), 'utf8').toString('base64');
}

function decodeCursor(cursor?: string): CursorData | null {
  if (!cursor) return null;
  try {
    const raw = Buffer.from(cursor, 'base64').toString('utf8');
    const parsed = JSON.parse(raw);
    if (parsed.lastDate && parsed.lastDocNo && parsed.lastLineId && parsed.runningBalance !== undefined) {
      return parsed as CursorData;
    }
    return null;
  } catch {
    return null;
  }
}

async function getAccountMeta(client: PoolClient, companyId: string, accountId: string) {
  const res = await client.query(
    `SELECT id, code, name, normal_side FROM app.account
     WHERE id = $1 AND company_id = $2 AND cancelled_at IS NULL`,
    [accountId, companyId]
  );
  if (res.rows.length === 0) {
    throw new HttpError(404, 'ACCOUNT_NOT_FOUND', '해당 계정을 찾을 수 없습니다');
  }
  return res.rows[0] as { id: string; code: string; name: string; normal_side: NormalSide };
}

export async function fetchGeneralLedger(
  client: PoolClient,
  companyId: string,
  query: GeneralLedgerQuery
): Promise<GeneralLedgerResponse> {
  const account = await getAccountMeta(client, companyId, query.account_id);
  const normalSide = account.normal_side;

  const openingParams: unknown[] = [companyId, query.account_id, query.from];
  let openingTax = '';
  if (query.tax_unit_id) {
    openingParams.push(query.tax_unit_id);
    openingTax = `AND je.tax_unit_id = $${openingParams.length}`;
  }
  const openRes = await client.query(`
    SELECT
      COALESCE(SUM(jl.base_debit_amount), 0)::text AS sum_debit,
      COALESCE(SUM(jl.base_credit_amount), 0)::text AS sum_credit
    FROM app.journal_line jl
    JOIN app.journal_entry je ON je.id = jl.journal_entry_id
    WHERE je.company_id = $1 AND jl.account_id = $2 AND je.status = 'POSTED'
      AND je.posting_date < $3 AND je.cancelled_at IS NULL AND jl.cancelled_at IS NULL
      ${openingTax}
  `, openingParams);

  const initDeb = BigInt(openRes.rows[0].sum_debit);
  const initCred = BigInt(openRes.rows[0].sum_credit);
  const openingBalance = normalSide === 'DEBIT' ? initDeb - initCred : initCred - initDeb;

  const closeParams: unknown[] = [companyId, query.account_id, query.to];
  let closeTax = '';
  if (query.tax_unit_id) {
    closeParams.push(query.tax_unit_id);
    closeTax = `AND je.tax_unit_id = $${closeParams.length}`;
  }
  const closeRes = await client.query(`
    SELECT
      COALESCE(SUM(jl.base_debit_amount), 0)::text AS sum_debit,
      COALESCE(SUM(jl.base_credit_amount), 0)::text AS sum_credit
    FROM app.journal_line jl
    JOIN app.journal_entry je ON je.id = jl.journal_entry_id
    WHERE je.company_id = $1 AND jl.account_id = $2 AND je.status = 'POSTED'
      AND je.posting_date <= $3 AND je.cancelled_at IS NULL AND jl.cancelled_at IS NULL
      ${closeTax}
  `, closeParams);
  const totDeb = BigInt(closeRes.rows[0].sum_debit);
  const totCred = BigInt(closeRes.rows[0].sum_credit);
  const closingBalance = normalSide === 'DEBIT' ? totDeb - totCred : totCred - totDeb;

  const limit = Math.min(Math.max(query.limit ?? 100, 1), 500);
  const cursorData = decodeCursor(query.cursor);

  const rowsParams: unknown[] = [companyId, query.account_id, query.from, query.to];
  let rowsTax = '';
  if (query.tax_unit_id) {
    rowsParams.push(query.tax_unit_id);
    rowsTax = `AND je.tax_unit_id = $${rowsParams.length}`;
  }
  let cursorClause = '';
  if (cursorData) {
    rowsParams.push(cursorData.lastDate, cursorData.lastDocNo, cursorData.lastLineId);
    const dIdx = rowsParams.length - 2;
    const docIdx = rowsParams.length - 1;
    const lIdx = rowsParams.length;
    cursorClause = `AND (je.posting_date, je.document_no, jl.id) > ($${dIdx}::date, $${docIdx}, $${lIdx}::uuid)`;
  }
  rowsParams.push(limit + 1);
  const limitIdx = rowsParams.length;

  const rowsRes = await client.query(`
    SELECT
      je.id AS journal_entry_id,
      je.document_no,
      to_char(je.posting_date, 'YYYY-MM-DD') AS posting_date,
      COALESCE(jl.memo, je.description) AS description,
      jl.base_debit_amount::text AS debit,
      jl.base_credit_amount::text AS credit,
      jl.id AS line_id
    FROM app.journal_line jl
    JOIN app.journal_entry je ON je.id = jl.journal_entry_id
    WHERE je.company_id = $1 AND jl.account_id = $2 AND je.status = 'POSTED'
      AND je.posting_date >= $3 AND je.posting_date <= $4
      AND je.cancelled_at IS NULL AND jl.cancelled_at IS NULL
      ${rowsTax}
      ${cursorClause}
    ORDER BY je.posting_date ASC, je.document_no ASC, jl.line_no ASC, jl.id ASC
    LIMIT $${limitIdx}
  `, rowsParams);

  const hasMore = rowsRes.rows.length > limit;
  const targetRows = hasMore ? rowsRes.rows.slice(0, limit) : rowsRes.rows;

  let currentBal = cursorData ? BigInt(cursorData.runningBalance) : openingBalance;
  const resultRows: GeneralLedgerRow[] = [];

  for (const r of targetRows) {
    const deb = BigInt(r.debit);
    const cred = BigInt(r.credit);
    if (normalSide === 'DEBIT') {
      currentBal = currentBal + deb - cred;
    } else {
      currentBal = currentBal + cred - deb;
    }
    resultRows.push({
      posting_date: r.posting_date,
      document_no: r.document_no,
      description: r.description,
      debit: deb.toString(),
      credit: cred.toString(),
      running_balance: currentBal.toString(),
      journal_entry_id: r.journal_entry_id,
    });
  }

  let nextCursor: string | null = null;
  if (hasMore && resultRows.length > 0) {
    const lastRow = targetRows[targetRows.length - 1];
    nextCursor = encodeCursor({
      lastDate: lastRow.posting_date,
      lastDocNo: lastRow.document_no,
      lastLineId: lastRow.line_id,
      runningBalance: currentBal.toString(),
    });
  }

  return {
    account_id: account.id,
    code: account.code,
    name: account.name,
    normal_side: normalSide,
    from: query.from,
    to: query.to,
    opening_balance: openingBalance.toString(),
    rows: resultRows,
    closing_balance: closingBalance.toString(),
    next_cursor: nextCursor,
  };
}
