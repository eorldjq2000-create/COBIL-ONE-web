import type { PoolClient } from 'pg';
import { HttpError } from '../http/errors';
import type { ContractActInput } from './types';

export async function executeContractAction(
  client: PoolClient,
  companyId: string,
  contractId: string,
  input: ContractActInput
) {
  const contractRes = await client.query(
    `SELECT * FROM app.sales_contract
     WHERE id = $1 AND company_id = $2
     FOR UPDATE`,
    [contractId, companyId]
  );

  if (contractRes.rowCount === 0) {
    throw new HttpError(404, 'CONTRACT_NOT_FOUND', '계약을 찾을 수 없습니다');
  }

  const contract = contractRes.rows[0];

  if (input.file_id) {
    const fileRes = await client.query(
      `SELECT id, status FROM app.file_object
       WHERE id = $1 AND company_id = $2`,
      [input.file_id, companyId]
    );
    if (fileRes.rowCount === 0) {
      throw new HttpError(400, 'FILE_NOT_FOUND', '첨부 파일을 찾을 수 없습니다');
    }
    if (fileRes.rows[0].status !== 'AVAILABLE') {
      throw new HttpError(400, 'FILE_NOT_AVAILABLE', '사용 가능한 상태의 첨부 파일이 아닙니다');
    }
  }

  let nextStatus: string;
  switch (input.action) {
    case 'ACTIVATE':
      if (contract.status !== 'DRAFT') {
        throw new HttpError(400, 'INVALID_TRANSITION', 'DRAFT 상태의 계약만 활성화할 수 있습니다');
      }
      nextStatus = 'ACTIVE';
      break;
    case 'SUSPEND':
      if (contract.status !== 'ACTIVE') {
        throw new HttpError(400, 'INVALID_TRANSITION', 'ACTIVE 상태의 계약만 중단할 수 있습니다');
      }
      nextStatus = 'SUSPENDED';
      break;
    case 'TERMINATE':
      if (!['ACTIVE', 'SUSPENDED', 'DRAFT'].includes(contract.status)) {
        throw new HttpError(400, 'INVALID_TRANSITION', '해지할 수 없는 계약 상태입니다');
      }
      nextStatus = 'TERMINATED';
      break;
    default:
      throw new HttpError(400, 'INVALID_ACTION', '지원하지 않는 계약 작업입니다');
  }

  const updateRes = await client.query(
    `UPDATE app.sales_contract
     SET status = $1, updated_at = clock_timestamp(), row_version = row_version + 1
     WHERE id = $2 AND company_id = $3
     RETURNING id, document_no, party_id, status, row_version`,
    [nextStatus, contractId, companyId]
  );

  return {
    contract: updateRes.rows[0],
    action: input.action,
    reason: input.reason || null,
  };
}
