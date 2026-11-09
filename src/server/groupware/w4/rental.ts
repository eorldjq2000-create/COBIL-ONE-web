import type { PoolClient } from 'pg';
import { HttpError } from '../../http/errors';
import type { RentalContractActInput, AssetsOverviewResult } from './types';

export async function actRentalContract(
  client: PoolClient,
  companyId: string,
  _memberId: string,
  contractId: string,
  input: RentalContractActInput
) {
  const contractRes = await client.query(
    `SELECT id, contract_no, rental_asset_id, status, periodic_amount_krw
     FROM app.rental_contract
     WHERE id = $1::uuid AND company_id = $2::uuid
     FOR UPDATE`,
    [contractId, companyId]
  );

  if (contractRes.rows.length === 0) {
    throw new HttpError(404, 'NOT_FOUND', '렌탈 계약을 찾을 수 없습니다');
  }

  const contract = contractRes.rows[0];

  if (input.action === 'ACTIVATE') {
    if (contract.status !== 'DRAFT') {
      throw new HttpError(409, 'CONFLICT', '초안(DRAFT) 상태의 계약만 개시할 수 있습니다');
    }

    // 1. 자산 잠금 및 중복 활성 계약 검사
    const assetRes = await client.query(
      `SELECT id, status FROM app.rental_asset
       WHERE id = $1::uuid AND company_id = $2::uuid
       FOR UPDATE`,
      [contract.rental_asset_id, companyId]
    );

    if (assetRes.rows.length === 0) {
      throw new HttpError(404, 'NOT_FOUND', '렌탈 자산을 찾을 수 없습니다');
    }

    const overlapCheck = await client.query(
      `SELECT id FROM app.rental_contract
       WHERE rental_asset_id = $1::uuid AND company_id = $2::uuid
         AND status = 'ACTIVE' AND id != $3::uuid`,
      [contract.rental_asset_id, companyId, contractId]
    );

    if (overlapCheck.rows.length > 0) {
      throw new HttpError(
        409,
        'CONFLICT',
        '해당 렌탈 자산에 이미 다른 활성 계약이 존재합니다'
      );
    }

    await client.query(
      `UPDATE app.rental_asset SET status = 'RENTED', updated_at = clock_timestamp()
       WHERE id = $1::uuid AND company_id = $2::uuid`,
      [contract.rental_asset_id, companyId]
    );

    const updated = await client.query(
      `UPDATE app.rental_contract SET status = 'ACTIVE', updated_at = clock_timestamp()
       WHERE id = $1::uuid AND company_id = $2::uuid RETURNING *`,
      [contractId, companyId]
    );
    return updated.rows[0];
  }

  if (input.action === 'SUSPEND') {
    if (contract.status !== 'ACTIVE') {
      throw new HttpError(409, 'CONFLICT', '활성(ACTIVE) 계약만 중지할 수 있습니다');
    }
    const updated = await client.query(
      `UPDATE app.rental_contract SET status = 'SUSPENDED', updated_at = clock_timestamp()
       WHERE id = $1::uuid AND company_id = $2::uuid RETURNING *`,
      [contractId, companyId]
    );
    return updated.rows[0];
  }

  if (input.action === 'RESUME') {
    if (contract.status !== 'SUSPENDED') {
      throw new HttpError(409, 'CONFLICT', '중지(SUSPENDED) 계약만 재개할 수 있습니다');
    }
    const updated = await client.query(
      `UPDATE app.rental_contract SET status = 'ACTIVE', updated_at = clock_timestamp()
       WHERE id = $1::uuid AND company_id = $2::uuid RETURNING *`,
      [contractId, companyId]
    );
    return updated.rows[0];
  }

  if (input.action === 'TERMINATE' || input.action === 'RETURN') {
    if (contract.status === 'TERMINATED' || contract.status === 'EXPIRED') {
      throw new HttpError(409, 'CONFLICT', '이미 종료되었거나 만료된 계약입니다');
    }

    const assetRes = await client.query(
      `SELECT id, status FROM app.rental_asset
       WHERE id = $1::uuid AND company_id = $2::uuid
       FOR UPDATE`,
      [contract.rental_asset_id, companyId]
    );

    if (input.action === 'RETURN' && assetRes.rows.length > 0 && assetRes.rows[0].status === 'AVAILABLE') {
      throw new HttpError(409, 'CONFLICT', '이미 반납 처리된 자산입니다 (이중 반납 방지)');
    }

    await client.query(
      `UPDATE app.rental_asset SET status = 'AVAILABLE', updated_at = clock_timestamp()
       WHERE id = $1::uuid AND company_id = $2::uuid`,
      [contract.rental_asset_id, companyId]
    );

    const updated = await client.query(
      `UPDATE app.rental_contract SET status = 'TERMINATED', updated_at = clock_timestamp()
       WHERE id = $1::uuid AND company_id = $2::uuid RETURNING *`,
      [contractId, companyId]
    );
    return updated.rows[0];
  }

  throw new HttpError(400, 'BAD_REQUEST', '지원하지 않는 렌탈 계약 액션입니다');
}

export async function getAssetsOverview(
  client: PoolClient,
  companyId: string
): Promise<AssetsOverviewResult> {
  const assetCounts = await client.query(
    `SELECT
       count(*)::int AS total,
       count(*) FILTER (WHERE status = 'AVAILABLE')::int AS available,
       count(*) FILTER (WHERE status = 'RENTED')::int AS rented
     FROM app.rental_asset
     WHERE company_id = $1::uuid`,
    [companyId]
  );

  const contractCounts = await client.query(
    `SELECT
       count(*)::int AS total,
       count(*) FILTER (WHERE status = 'ACTIVE')::int AS active,
       count(*) FILTER (WHERE status = 'DRAFT')::int AS draft,
       COALESCE(SUM(periodic_amount_krw) FILTER (WHERE status = 'ACTIVE'), 0)::bigint AS monthly_revenue
     FROM app.rental_contract
     WHERE company_id = $1::uuid`,
    [companyId]
  );

  const a = assetCounts.rows[0] ?? { total: 0, available: 0, rented: 0 };
  const c = contractCounts.rows[0] ?? { total: 0, active: 0, draft: 0, monthly_revenue: 0 };

  return {
    assets: {
      total: a.total,
      available: a.available,
      rented: a.rented,
    },
    contracts: {
      total: c.total,
      active: c.active,
      draft: c.draft,
    },
    monthlyRevenueKrw: Number(c.monthly_revenue),
  };
}
