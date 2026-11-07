import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';

const columns = `id,document_no,period_start::text,period_end::text,status,formula_version,
  total_actual_cost_krw::text,total_standard_cost_krw::text,total_variance_krw::text,
  finished_cost_krw::text,wip_cost_krw::text`;

export async function listCosting(client: PoolClient, company: string, branch: string | null, month?: string) {
  const { rows } = await client.query(`SELECT ${columns} FROM app.cost_run WHERE company_id=$1
    AND ($2::uuid IS NULL OR branch_id=$2) AND cancelled_at IS NULL
    AND ($3::date IS NULL OR period_start=$3) ORDER BY period_start DESC,id DESC LIMIT 100`,
  [company, branch, month ? `${month}-01` : null]);
  return { rows };
}

export async function getCosting(client: PoolClient, company: string, branch: string | null, id: string) {
  const head = await client.query(`SELECT ${columns} FROM app.cost_run WHERE company_id=$1 AND id=$2
    AND ($3::uuid IS NULL OR branch_id=$3) AND cancelled_at IS NULL`, [company, id, branch]);
  if (!head.rows.length) throw new HttpError(404, 'NOT_FOUND', '원가 계산 결과를 찾을 수 없습니다');
  const components = await client.query(`SELECT id,production_order_id,allocation_basis->>'item_id' AS item_id,
    component_type,amount_krw::text,allocation_basis->>'finished_amount_krw' AS finished_amount_krw,
    allocation_basis->>'wip_amount_krw' AS wip_amount_krw,
    allocation_basis->>'standard_amount_krw' AS standard_amount_krw,
    allocation_basis->>'variance_amount_krw' AS variance_amount_krw,allocation_basis
    FROM app.cost_component WHERE company_id=$1 AND cost_run_id=$2 ORDER BY production_order_id,component_type`, [company, id]);
  return { run: head.rows[0], components: components.rows };
}
