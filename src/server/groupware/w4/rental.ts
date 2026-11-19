import type { PoolClient } from 'pg';
import { HttpError } from '../../http/errors';
import type { RentalContractActInput, AssetsOverviewResult } from './types';

export async function actRentalContract(
  client: PoolClient, companyId: string, _memberId: string, contractId: string, input: RentalContractActInput
) {
  const cRes = await client.query(
    `SELECT id, contract_no, rental_asset_id, status, periodic_amount_krw FROM app.rental_contract
     WHERE id = $1::uuid AND company_id = $2::uuid AND cancelled_at IS NULL FOR UPDATE`,
    [contractId, companyId]
  );
  if (cRes.rows.length === 0) throw new HttpError(404, 'NOT_FOUND', '렌탈 계약을 찾을 수 없습니다');
  const contract = cRes.rows[0];

  const checkOverlap = async () => {
    const r = await client.query(
      `SELECT id FROM app.rental_contract WHERE rental_asset_id = $1::uuid AND company_id = $2::uuid
         AND status IN ('ACTIVE', 'SUSPENDED') AND cancelled_at IS NULL AND id != $3::uuid`,
      [contract.rental_asset_id, companyId, contractId]
    );
    if (r.rows.length > 0) throw new HttpError(409, 'CONFLICT', '해당 렌탈 자산에 다른 활성/중지 계약이 존재합니다');
  };

  const emitEvent = (topic: string, key: string, payload: Record<string, unknown>) =>
    client.query(
      `INSERT INTO app.outbox_event (id, company_id, topic, aggregate_type, aggregate_id, dedupe_key, payload)
       VALUES (app.uuidv7(), $1::uuid, $2, 'rental_contract', $3::uuid, $4, $5)`,
      [companyId, topic, contractId, `${contractId}:${key}`, JSON.stringify(payload)]
    );

  if (input.action === 'ACTIVATE') {
    if (contract.status !== 'DRAFT') throw new HttpError(409, 'CONFLICT', '초안(DRAFT) 상태의 계약만 개시할 수 있습니다');
    const aRes = await client.query(`SELECT id FROM app.rental_asset WHERE id = $1::uuid AND company_id = $2::uuid AND cancelled_at IS NULL FOR UPDATE`, [contract.rental_asset_id, companyId]);
    if (aRes.rows.length === 0) throw new HttpError(404, 'NOT_FOUND', '렌탈 자산을 찾을 수 없습니다');
    await checkOverlap();
    await client.query(`UPDATE app.rental_asset SET status = 'RENTED', updated_at = clock_timestamp() WHERE id = $1::uuid AND company_id = $2::uuid`, [contract.rental_asset_id, companyId]);
    const up = await client.query(`UPDATE app.rental_contract SET status = 'ACTIVE', updated_at = clock_timestamp() WHERE id = $1::uuid AND company_id = $2::uuid RETURNING *`, [contractId, companyId]);
    await emitEvent('rental_contract_activated', 'ACTIVATE', { contract_id: contractId, asset_id: contract.rental_asset_id });
    return up.rows[0];
  }

  if (input.action === 'SUSPEND') {
    if (contract.status !== 'ACTIVE') throw new HttpError(409, 'CONFLICT', '활성(ACTIVE) 계약만 중지할 수 있습니다');
    const up = await client.query(`UPDATE app.rental_contract SET status = 'SUSPENDED', updated_at = clock_timestamp() WHERE id = $1::uuid AND company_id = $2::uuid RETURNING *`, [contractId, companyId]);
    await emitEvent('rental_contract_suspended', 'SUSPEND', { contract_id: contractId, reason: input.reason ?? '' });
    return up.rows[0];
  }

  if (input.action === 'RESUME') {
    if (contract.status !== 'SUSPENDED') throw new HttpError(409, 'CONFLICT', '중지(SUSPENDED) 계약만 재개할 수 있습니다');
    await checkOverlap();
    await client.query(`UPDATE app.rental_asset SET status = 'RENTED', updated_at = clock_timestamp() WHERE id = $1::uuid AND company_id = $2::uuid`, [contract.rental_asset_id, companyId]);
    const up = await client.query(`UPDATE app.rental_contract SET status = 'ACTIVE', updated_at = clock_timestamp() WHERE id = $1::uuid AND company_id = $2::uuid RETURNING *`, [contractId, companyId]);
    await emitEvent('rental_contract_resumed', 'RESUME', { contract_id: contractId });
    return up.rows[0];
  }

  if (input.action === 'TERMINATE' || input.action === 'RETURN') {
    if (contract.status === 'TERMINATED' || contract.status === 'EXPIRED') throw new HttpError(409, 'CONFLICT', '이미 종료되었거나 만료된 계약입니다');
    if (contract.status !== 'DRAFT') {
      const aRes = await client.query(`SELECT id, status FROM app.rental_asset WHERE id = $1::uuid AND company_id = $2::uuid FOR UPDATE`, [contract.rental_asset_id, companyId]);
      if (input.action === 'RETURN' && aRes.rows.length > 0 && aRes.rows[0].status === 'AVAILABLE') {
        throw new HttpError(409, 'CONFLICT', '이미 반납 처리된 자산입니다 (이중 반납 방지)');
      }
      await client.query(`UPDATE app.rental_asset SET status = 'AVAILABLE', updated_at = clock_timestamp() WHERE id = $1::uuid AND company_id = $2::uuid`, [contract.rental_asset_id, companyId]);
    }
    const up = await client.query(`UPDATE app.rental_contract SET status = 'TERMINATED', updated_at = clock_timestamp() WHERE id = $1::uuid AND company_id = $2::uuid RETURNING *`, [contractId, companyId]);
    await emitEvent('rental_contract_terminated', 'TERM', { contract_id: contractId, previous_status: contract.status });
    return up.rows[0];
  }

  throw new HttpError(400, 'BAD_REQUEST', '지원하지 않는 렌탈 계약 액션입니다');
}

export async function getAssetsOverview(client: PoolClient, companyId: string): Promise<AssetsOverviewResult> {
  const aRes = await client.query(
    `SELECT count(*)::int AS total, count(*) FILTER (WHERE status = 'AVAILABLE')::int AS available,
            count(*) FILTER (WHERE status = 'RENTED')::int AS rented FROM app.rental_asset WHERE company_id = $1::uuid AND cancelled_at IS NULL`,
    [companyId]
  );
  const cRes = await client.query(
    `SELECT count(*)::int AS total, count(*) FILTER (WHERE status = 'ACTIVE')::int AS active,
            count(*) FILTER (WHERE status = 'DRAFT')::int AS draft,
            COALESCE(SUM(periodic_amount_krw) FILTER (WHERE status = 'ACTIVE'), 0)::bigint AS monthly_revenue
     FROM app.rental_contract WHERE company_id = $1::uuid AND cancelled_at IS NULL`,
    [companyId]
  );
  const a = aRes.rows[0] ?? { total: 0, available: 0, rented: 0 };
  const c = cRes.rows[0] ?? { total: 0, active: 0, draft: 0, monthly_revenue: 0 };
  return {
    assets: { total: a.total, available: a.available, rented: a.rented },
    contracts: { total: c.total, active: c.active, draft: c.draft },
    monthlyRevenueKrw: Number(c.monthly_revenue),
  };
}
