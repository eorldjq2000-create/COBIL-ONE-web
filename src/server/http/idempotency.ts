import crypto from 'node:crypto';
import { PoolClient } from 'pg';

export interface IdempotentPayload {
  requestHash: string;
  responseStatus: number;
  responseBody: unknown;
}

export function computeRequestHash(rawBody: string): string {
  return crypto.createHash('sha256').update(rawBody).digest('hex');
}

export async function findIdempotentRecord(
  client: PoolClient,
  companyId: string,
  key: string
): Promise<IdempotentPayload | null> {
  const res = await client.query(
    `SELECT payload FROM app.outbox_event
     WHERE company_id = $1 AND topic = 'idempotency' AND dedupe_key = $2
     LIMIT 1`,
    [companyId, key]
  );
  if (res.rows.length === 0) {
    return null;
  }
  return res.rows[0].payload as IdempotentPayload;
}

export async function saveIdempotentRecord(
  client: PoolClient,
  companyId: string,
  key: string,
  payload: IdempotentPayload
): Promise<void> {
  const aggregateId = crypto.randomUUID();
  await client.query(
    `INSERT INTO app.outbox_event (
      id, company_id, topic, aggregate_type, aggregate_id, dedupe_key, payload, status
    ) VALUES (
      app.uuidv7(), $1, 'idempotency', 'idempotency', $2, $3, $4, 'DELIVERED'
    ) ON CONFLICT (company_id, topic, dedupe_key) DO UPDATE
      SET payload = EXCLUDED.payload, status = 'DELIVERED'`,
    [companyId, aggregateId, key, JSON.stringify(payload)]
  );
}
