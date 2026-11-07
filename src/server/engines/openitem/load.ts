import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';
import { reject, type MoneyLine } from './calc';
import type { RunInput } from './schema';

export interface SourceLine extends MoneyLine {
  id: string;
  journal_entry_id: string;
  company_id: string;
  branch_id: string | null;
  tax_unit_id: string | null;
  account_id: string;
  party_id: string | null;
  due_date: string | null;
  cancelled_at: unknown;
  posting_date: string;
  ledger_side: 'AR' | 'AP';
}

export async function loadSources(client: PoolClient, company: string, branch: string | null, input: RunInput) {
  const refs = [...new Set(input.allocations.flatMap(pair => [pair.debit_journal_line_id, pair.credit_journal_line_id]))];
  const referenced = await client.query('SELECT id,journal_entry_id FROM app.journal_line WHERE company_id=$1 AND id=ANY($2::uuid[])', [company, refs]);
  if (referenced.rows.length !== refs.length) throw new HttpError(404, 'NOT_FOUND', '분개선을 찾을 수 없습니다');
  const entryIds = [...new Set([...input.journal_entry_ids, ...referenced.rows.map(row => row.journal_entry_id as string)])];
  const entries = await client.query(`SELECT *, posting_date::text FROM app.journal_entry
    WHERE company_id=$1 AND id=ANY($2::uuid[]) AND ($3::uuid IS NULL OR branch_id=$3)
    ORDER BY id FOR UPDATE`, [company, entryIds, branch]);
  if (entries.rows.length !== entryIds.length) throw new HttpError(404, 'NOT_FOUND', '전표를 찾을 수 없습니다');
  if (entries.rows.some(row => row.status !== 'POSTED' || row.cancelled_at)) reject('NOT_POSTED', '게시된 유효 전표만 미결 원장으로 만들 수 있습니다');
  const lines = await client.query(`SELECT *, due_date::text, exchange_rate_date::text FROM app.journal_line
    WHERE company_id=$1 AND journal_entry_id=ANY($2::uuid[]) ORDER BY id FOR UPDATE`, [company, entryIds]);
  const accountIds = [...new Set(lines.rows.map(row => row.account_id))];
  const accounts = await client.query('SELECT * FROM app.account WHERE company_id=$1 AND id=ANY($2::uuid[]) ORDER BY id FOR SHARE', [company, accountIds]);
  const parties = await client.query('SELECT id,branch_id,cancelled_at FROM app.party WHERE company_id=$1 AND id=ANY($2::uuid[]) ORDER BY id FOR SHARE',
    [company, [...new Set(lines.rows.flatMap(row => row.party_id ? [row.party_id] : []))]]);
  const controlled: SourceLine[] = [];
  for (const row of lines.rows) {
    const entry = entries.rows.find(entry => entry.id === row.journal_entry_id)!;
    const account = accounts.rows.find(account => account.id === row.account_id);
    if (!account || account.cancelled_at || row.cancelled_at
      || row.branch_id !== entry.branch_id || row.tax_unit_id !== entry.tax_unit_id) {
      reject('INVALID_SOURCE', '전표와 분개선의 범위 또는 계정이 올바르지 않습니다');
    }
    const side = String(account.control_type ?? '').trim().toUpperCase();
    if (side !== 'AR' && side !== 'AP') continue;
    const party = parties.rows.find(party => party.id === row.party_id);
    if (!party || party.cancelled_at || (party.branch_id && party.branch_id !== row.branch_id)
      || (account.branch_id && account.branch_id !== row.branch_id)) {
      reject('INVALID_PARTY', '채권·채무 분개선에 같은 범위의 거래처와 계정이 필요합니다');
    }
    controlled.push({ ...row, posting_date: entry.posting_date, ledger_side: side });
  }
  for (const id of input.journal_entry_ids) {
    if (!controlled.some(line => line.journal_entry_id === id)) reject('NO_OPEN_ITEMS', '전표에 채권·채무 분개선이 없습니다');
  }
  return { entries: entries.rows, lines: controlled, refs };
}
