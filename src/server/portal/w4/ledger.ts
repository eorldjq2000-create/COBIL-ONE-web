import type { PoolClient } from 'pg';
import type {
  PortalLedgerDto,
  PortalLedgerEntryDto,
  PortalLedgerStatementDto,
  PortalSessionContext,
} from './types';
import { parsePaginationParams } from './queries';
import { toKstDateString } from '@/lib/kst';

export async function listPortalLedger(
  client: PoolClient,
  session: PortalSessionContext,
  params: Record<string, any>
): Promise<{ rows: PortalLedgerDto[]; total: number }> {
  const { limit, offset } = parsePaginationParams(params);
  const rowsRes = await client.query(
    `SELECT id, party_id, due_date, original_amount_krw, status, created_at
     FROM app.open_item
     WHERE company_id = $1 AND party_id = $2
     ORDER BY created_at DESC
     LIMIT $3 OFFSET $4`,
    [session.companyId, session.partyId, limit, offset]
  );

  const countRes = await client.query(
    `SELECT COUNT(*)::int AS count
     FROM app.open_item
     WHERE company_id = $1 AND party_id = $2`,
    [session.companyId, session.partyId]
  );

  return {
    rows: rowsRes.rows,
    total: countRes.rows[0]?.count || 0,
  };
}

function defaultThreeMonthsBefore(toDateStr: string): string {
  const parts = toDateStr.split('-').map(Number);
  const y = parts[0];
  const m = parts[1];
  const d = parts[2];

  let targetYear = y;
  let targetMonthIndex = m - 1 - 3;
  if (targetMonthIndex < 0) {
    targetMonthIndex += 12;
    targetYear -= 1;
  }
  const targetMonth = targetMonthIndex + 1;
  const maxDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const targetDay = Math.min(d, maxDay);

  const mm = String(targetMonth).padStart(2, '0');
  const dd = String(targetDay).padStart(2, '0');
  return `${targetYear}-${mm}-${dd}`;
}

export async function getPortalLedgerStatement(
  client: PoolClient,
  session: PortalSessionContext,
  params: { from?: string; to?: string } = {}
): Promise<PortalLedgerStatementDto> {
  const to = params.to || toKstDateString();
  const from = params.from || defaultThreeMonthsBefore(to);

  const query = `SELECT to_char(je.posting_date,'YYYY-MM-DD') AS date, je.document_no, oi.original_amount_krw::bigint AS amt, oi.id FROM app.open_item oi JOIN app.journal_line jl ON jl.id = oi.journal_line_id JOIN app.journal_entry je ON je.id = jl.journal_entry_id WHERE oi.company_id = $1 AND oi.party_id = $2 AND oi.ledger_side = 'AR' AND oi.status <> 'VOID' AND je.status = 'POSTED' AND je.posting_date <= $3 ORDER BY je.posting_date, oi.id`;

  const res = await client.query(query, [session.companyId, session.partyId, to]);

  let runningBalance = 0;
  let opening_balance = 0;
  let truncated = false;
  const entries: PortalLedgerEntryDto[] = [];

  for (const row of res.rows) {
    const amt = Number(row.amt);
    runningBalance += amt;

    if (row.date < from) {
      opening_balance = runningBalance;
    } else if (row.date <= to) {
      if (entries.length < 500) {
        entries.push({
          date: row.date,
          type: amt > 0 ? 'SALE' : 'COLLECTION',
          amount: Math.abs(amt),
          balance: runningBalance,
          ref_no: row.document_no ?? null,
        });
      } else {
        truncated = true;
      }
    }
  }

  return {
    balance: runningBalance,
    as_of: to,
    opening_balance,
    entries,
    truncated,
  };
}
