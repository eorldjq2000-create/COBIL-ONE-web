import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';
import { buildInputs } from './buildInputs';
import { calculateMonthly } from './calcMonthly';
import { periodDates, readOpening, readSettings } from './period';
import { readSources } from './readSources';
import { FORMULA_VERSION } from './schema';

export async function runCosting(client: PoolClient, company: string, branch: string | null, month: string) {
  const period = await periodDates(client, month);
  await client.query('SELECT app.lock_costing_inputs($1,$2,$3::date)', [company, branch, period.start]);
  const opening = await readOpening(client, company, branch, period.start, period.end);
  const settings = await readSettings(client, company, branch, period.start);
  const sources = await readSources(client, company, branch);
  let result: ReturnType<typeof calculateMonthly>;
  try {
    const { inputs, overhead } = buildInputs(sources, opening, period.start, period.end);
    result = calculateMonthly(inputs, overhead, settings);
  } catch (error) {
    if (error instanceof RangeError) {
      throw new HttpError(409, 'COSTING_INVALID_INPUT', '원가 입력 금액·수량·배부 기준을 확인해 주세요');
    }
    throw error;
  }
  const number = await client.query<{ doc_no: string }>(
    `SELECT app.next_document_no('CST',NULL,$1::date) AS doc_no`, [period.end]);
  const { summary, components } = result;
  const head = await client.query(`INSERT INTO app.cost_run
    (company_id,branch_id,document_no,period_start,period_end,input_snapshot,formula_version,
     total_actual_cost_krw,total_standard_cost_krw,total_variance_krw,finished_cost_krw,wip_cost_krw)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id,document_no,company_id,branch_id`,
  [company, branch, number.rows[0].doc_no, period.start, period.end,
    JSON.stringify({ settings, sources, opening }), FORMULA_VERSION,
    summary.actual, summary.standard, summary.variance, summary.finished, summary.wip]);
  const run = head.rows[0];
  let written = 0;
  for (const row of components) {
    const inserted = await client.query(`INSERT INTO app.cost_component
      (company_id,branch_id,cost_run_id,production_order_id,component_type,amount_krw,allocation_basis)
      VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [company, branch, run.id, row.orderId, row.type, row.amount.toString(), JSON.stringify({
      ...row.basis, engine: FORMULA_VERSION, item_id: row.itemId,
      finished_amount_krw: row.finished.toString(), wip_amount_krw: row.wip.toString(),
      standard_amount_krw: row.standard.toString(), variance_amount_krw: row.variance.toString(),
    })]);
    written += inserted.rowCount ?? 0;
  }
  await client.query(`UPDATE app.cost_run SET status='CALCULATED' WHERE company_id=$1 AND id=$2`, [company, run.id]);
  return { run: { ...run, month, status: 'CALCULATED' },
    rows_written: { cost_run: head.rowCount, cost_component: written }, summary };
}
