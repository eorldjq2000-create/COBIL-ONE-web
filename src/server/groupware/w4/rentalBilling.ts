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
  // 1. 계약 상태 검증
  const contractRes = await client.query(
    `SELECT id, contract_no, status, periodic_amount_krw
     FROM app.rental_contract
     WHERE id = $1::uuid AND company_id = $2::uuid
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

  // 2. 동일 청구일자 중복 확인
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

  const amount = input.amount_krw ?? contract.periodic_amount_krw;
  const scheduleId = await client.query(`SELECT app.uuidv7() AS id`).then((r) => r.rows[0].id);

  // 3. 청구 일정 생성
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

  // 4. 송장 연결 행 생성
  const invoiceId = await client.query(`SELECT app.uuidv7() AS id`).then((r) => r.rows[0].id);
  const linkRes = await client.query(
    `INSERT INTO app.rental_invoice_link (
       id, company_id, billing_schedule_id, invoice_type, invoice_id
     ) VALUES (
       app.uuidv7(), $1::uuid, $2::uuid, 'SALES_INVOICE', $3::uuid
     ) RETURNING *`,
    [companyId, scheduleId, invoiceId]
  );

  // 5. 회계 연동 이벤트 신호 (outbox)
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
    invoiceLink: linkRes.rows[0],
  };
}

export async function depositRentalContract(
  client: PoolClient,
  companyId: string,
  _memberId: string,
  contractId: string,
  input: RentalContractDepositInput
) {
  // 1. 계약 유효성 검사
  const contractRes = await client.query(
    `SELECT id, status FROM app.rental_contract
     WHERE id = $1::uuid AND company_id = $2::uuid
     FOR UPDATE`,
    [contractId, companyId]
  );

  if (contractRes.rows.length === 0) {
    throw new HttpError(404, 'NOT_FOUND', '렌탈 계약을 찾을 수 없습니다');
  }

  // 2. 보증금 잔액 초과 반환/몰수 방어
  if (input.event_type === 'RETURN' || input.event_type === 'FORFEIT') {
    const netRes = await client.query(
      `SELECT COALESCE(SUM(
         CASE WHEN event_type = 'RECEIPT' THEN amount_krw ELSE -amount_krw END
       ), 0)::bigint AS net_deposit
       FROM app.rental_deposit
       WHERE rental_contract_id = $1::uuid AND company_id = $2::uuid`,
      [contractId, companyId]
    );

    const netDeposit = Number(netRes.rows[0]?.net_deposit ?? 0);
    if (input.amount_krw > netDeposit) {
      throw new HttpError(
        409,
        'CONFLICT',
        `보증금 잔액(${netDeposit}원)을 초과하여 반환 또는 몰수할 수 없습니다`
      );
    }
  }

  const journalEntryId = input.journal_entry_id ?? (
    await client.query(`SELECT app.uuidv7() AS id`).then((r) => r.rows[0].id)
  );

  // 3. 보증금 기록 생성
  const depositRes = await client.query(
    `INSERT INTO app.rental_deposit (
       id, company_id, rental_contract_id, event_type, amount_krw,
       event_date, journal_entry_id
     ) VALUES (
       app.uuidv7(), $1::uuid, $2::uuid, $3, $4, $5, $6::uuid
     ) RETURNING *`,
    [
      companyId,
      contractId,
      input.event_type,
      input.amount_krw,
      input.event_date,
      journalEntryId,
    ]
  );

  return depositRes.rows[0];
}
