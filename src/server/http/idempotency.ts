import crypto from 'node:crypto';
import { PoolClient } from 'pg';
import { HttpError } from './errors';

export interface IdempotentPayload {
  requestHash: string;
  responseStatus: number;
  responseBody: unknown;
}

export type IdempotencyAcquireResult =
  | { action: 'PROCEED' }
  | { action: 'CACHED'; status: number; body: unknown };

export function computeRequestHash(rawBody: string): string {
  return crypto.createHash('sha256').update(rawBody).digest('hex');
}

export async function acquireOrWaitIdempotentRecord(
  client: PoolClient,
  companyId: string,
  key: string,
  requestHash: string
): Promise<IdempotencyAcquireResult> {
  const aggregateId = crypto.randomUUID();
  const initialPayload = { requestHash, status: 'PENDING' };

  // 1. 선점 시도: INSERT ... ON CONFLICT DO NOTHING RETURNING id
  const insertRes = await client.query(
    `INSERT INTO app.outbox_event (
      id, company_id, topic, aggregate_type, aggregate_id, dedupe_key, payload, status
    ) VALUES (
      app.uuidv7(), $1, 'idempotency', 'idempotency', $2, $3, $4, 'PENDING'
    ) ON CONFLICT (company_id, topic, dedupe_key) DO NOTHING
    RETURNING id`,
    [companyId, aggregateId, key, JSON.stringify(initialPayload)]
  );

  if (insertRes.rows.length > 0) {
    return { action: 'PROCEED' };
  }

  // 2. 선점 실패: 기존 행 FOR UPDATE 로 대기 및 잠금 획득
  const selectRes = await client.query(
    `SELECT status, payload FROM app.outbox_event
     WHERE company_id = $1 AND topic = 'idempotency' AND dedupe_key = $2
     FOR UPDATE`,
    [companyId, key]
  );

  if (selectRes.rows.length === 0) {
    // 선점 트랜잭션이 롤백되어 행이 사라진 경우 재선점 시도
    const retryRes = await client.query(
      `INSERT INTO app.outbox_event (
        id, company_id, topic, aggregate_type, aggregate_id, dedupe_key, payload, status
      ) VALUES (
        app.uuidv7(), $1, 'idempotency', 'idempotency', $2, $3, $4, 'PENDING'
      ) ON CONFLICT (company_id, topic, dedupe_key) DO NOTHING
      RETURNING id`,
      [companyId, aggregateId, key, JSON.stringify(initialPayload)]
    );
    if (retryRes.rows.length > 0) {
      return { action: 'PROCEED' };
    }
    throw new HttpError(409, 'CONFLICT', '동일한 Idempotency-Key 작업이 아직 진행 중입니다');
  }

  const existing = selectRes.rows[0];
  const payload = existing.payload as {
    requestHash?: string;
    responseStatus?: number;
    responseBody?: unknown;
  };

  if (payload.requestHash !== requestHash) {
    throw new HttpError(409, 'CONFLICT', '동일한 Idempotency-Key에 다른 본문이 전송되었습니다');
  }

  if (existing.status !== 'DELIVERED') {
    throw new HttpError(409, 'CONFLICT', '동일한 Idempotency-Key 작업이 아직 진행 중입니다');
  }

  return {
    action: 'CACHED',
    status: payload.responseStatus ?? 200,
    body: payload.responseBody,
  };
}

export async function saveIdempotentRecord(
  client: PoolClient,
  companyId: string,
  key: string,
  payload: IdempotentPayload
): Promise<void> {
  await client.query(
    `UPDATE app.outbox_event
     SET status = 'DELIVERED',
         payload = $1,
         updated_at = clock_timestamp()
     WHERE company_id = $2 AND topic = 'idempotency' AND dedupe_key = $3`,
    [JSON.stringify(payload), companyId, key]
  );
}
