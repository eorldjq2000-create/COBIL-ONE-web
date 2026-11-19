import type { PoolClient } from 'pg';
import { HttpError } from '../../http/errors';
import type { RentalContractBillInput, RentalContractDepositInput } from './types';

export async function billRentalContract(
  client: PoolClient,
  companyId: string,
  _memberId: string,
  contractId: string,
  input: RentalContractBillInput
) {
  // 1. 달력 유효 일자 검증 (달력에 없는 날짜는 400 거부)
  const [y, m, d] = input.billing_date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() + 1 !== m ||
    dt.getUTCDate() !== d
  ) {
    throw new HttpError(400, 'BAD_REQUEST', '달력에 존재하지 않는 청구일자입니다');
  }

  // 2. 계약 상태 및 기간 검증
  const contractRes = await client.query(
    `SELECT id, contract_no, status, starts_on, ends_on, billing_cycle, periodic_amount_krw
     FROM app.rental_contract
     WHERE id = $1::uuid AND company_id = $2::uuid AND cancelled_at IS NULL
     FOR UPDATE`,
    [contractId, companyId]
  );

  if (contractRes.rows.length === 0) {
    throw new HttpError(404, 'NOT_FOUND', '렌탈 계약을 찾을 수 없습니다');
  }

  const contract = contractRes.rows[0];
  if (contract.status !== 'ACTIVE') {
    throw new HttpError(
      409,
      'CONFLICT',
      '활성 상태(ACTIVE)의 계약만 청구 일정을 생성할 수 있습니다'
    );
  }

  // 계약 기간 검증
  if (
    input.billing_date < contract.starts_on ||
    (contract.ends_on && input.billing_date > contract.ends_on)
  ) {
    throw new HttpError(400, 'BAD_REQUEST', '계약 기간 밖의 청구일자입니다');
  }

  // 3. 동일 청구일자 중복 확인
  const dupCheck = await client.query(
    `SELECT id FROM app.rental_billing_schedule
     WHERE rental_contract_id = $1::uuid AND billing_date = $2
       AND company_id = $3::uuid`,
    [contractId, input.billing_date, companyId]
  );

  if (dupCheck.rows.length > 0) {
    throw new HttpError(
      409,
      'CONFLICT',
      '해당 청구일자에 이미 생성된 청구 일정이 존재합니다'
    );
  }

  // 청구액은 서버가 계약 조건(periodic_amount_krw)에 따라 결정
  const amount = contract.periodic_amount_krw;
  const scheduleId = await client.query(`SELECT app.uuidv7() AS id`).then((r) => r.rows[0].id);

  // 4. 청구 일정 생성
  const scheduleRes = await client.query(
    `INSERT INTO app.rental_billing_schedule (
       id, company_id, rental_contract_id, billing_date, amount_krw,
       idempotency_key, status
     ) VALUES (
       $1::uuid, $2::uuid, $3::uuid, $4, $5, $6, 'GENERATED'
     ) RETURNING *`,
    [
      scheduleId,
      companyId,
      contractId,
      input.billing_date,
      amount,
      input.idempotency_key,
    ]
  );

  // 5. 회계 연동 이벤트 신호 (outbox) — 가짜 invoice_id 생성 금지, F/B 인계 신호
  await client.query(
    `INSERT INTO app.outbox_event (
       id, company_id, topic, aggregate_type, aggregate_id, dedupe_key, payload
     ) VALUES (
       app.uuidv7(), $1::uuid, 'rental_billed', 'rental_billing_schedule', $2::uuid, $3, json_build_object(
         'schedule_id', $2::text,
         'contract_id', $4::text,
         'amount_krw', $5::bigint
       )
     )`,
    [companyId, scheduleId, input.idempotency_key, contractId, amount]
  );

  return {
    schedule: scheduleRes.rows[0],
    invoiceLink: null,
  };
}

export async function depositRentalContract(
  client: PoolClient,
  companyId: string,
  _memberId: string,
  contractId: string,
  _input: RentalContractDepositInput
) {
  // 1. 계약 유효성 및 회사 격리 검증 (타사 계약 시 404 NOT_FOUND)
  const contractRes = await client.query(
    `SELECT id, status FROM app.rental_contract
     WHERE id = $1::uuid AND company_id = $2::uuid AND cancelled_at IS NULL
     FOR UPDATE`,
    [contractId, companyId]
  );

  if (contractRes.rows.length === 0) {
    throw new HttpError(404, 'NOT_FOUND', '렌탈 계약을 찾을 수 없습니다');
  }

  // 2. 가짜 UUID(journal_entry_id) 생성 금지 — 전표 원장 연동(F/B) 전까지 503 차단
  throw new HttpError(
    503,
    'LEDGER_INTEGRATION_REQUIRED',
    '보증금 전표 원장 연동(F/B)이 필요합니다'
  );
}
