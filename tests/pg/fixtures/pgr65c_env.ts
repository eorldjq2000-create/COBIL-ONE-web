import type { Client } from 'pg';
import crypto from 'node:crypto';
import { POST as backfillPOST } from '@/app/api/v2/cron/module-backfill/route';

export async function setW4(admin: Client, companyId: string, moduleIds: string[], enabled: boolean): Promise<void> {
  await admin.query(
    `UPDATE app.company_feature_module SET enabled=$3, updated_at=clock_timestamp()
     WHERE company_id=$1 AND module_id = ANY($2::text[])`,
    [companyId, moduleIds, enabled]
  );
  const res = await admin.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM app.company_feature_module
     WHERE company_id=$1 AND module_id = ANY($2::text[]) AND enabled=$3`,
    [companyId, moduleIds, enabled]
  );
  if (res.rows[0].count !== moduleIds.length) {
    throw new Error(`setW4 count mismatch: expected ${moduleIds.length}, got ${res.rows[0].count}`);
  }
}

export async function setAccessMode(admin: Client, companyId: string, moduleIds: string[], mode: 'ON' | 'READ_ONLY'): Promise<void> {
  await admin.query(
    `UPDATE app.company_feature_module SET access_mode=$3, updated_at=clock_timestamp()
     WHERE company_id=$1 AND module_id = ANY($2::text[])`,
    [companyId, moduleIds, mode]
  );
  const res = await admin.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM app.company_feature_module
     WHERE company_id=$1 AND module_id = ANY($2::text[]) AND access_mode=$3`,
    [companyId, moduleIds, mode]
  );
  if (res.rows[0].count !== moduleIds.length) {
    throw new Error(`setAccessMode count mismatch: expected ${moduleIds.length}, got ${res.rows[0].count}`);
  }
}

export async function insertActivation(admin: Client, companyId: string, actorMemberId: string, newLinks: string[]): Promise<string> {
  const payload = JSON.stringify({ modules: [], newLinks, actorId: actorMemberId });
  const res = await admin.query<{ id: string }>(
    `INSERT INTO app.outbox_event (id, company_id, topic, aggregate_type, aggregate_id, dedupe_key, payload)
     VALUES (app.uuidv7(), $1, 'modules_activated', 'company', $1, $2, $3::jsonb) RETURNING id`,
    [companyId, crypto.randomUUID(), payload]
  );
  return res.rows[0].id;
}

export async function runBackfill(secret?: string): Promise<{ status: number; json: any }> {
  const headers: Record<string, string> = {};
  const s = secret !== undefined ? secret : process.env.CRON_SECRET;
  if (s !== undefined && s !== '') {
    headers['x-cron-secret'] = s;
  }
  const req = new Request('http://localhost/api/v2/cron/module-backfill', {
    method: 'POST',
    headers,
  });
  const res = await backfillPOST(req);
  return { status: res.status, json: await res.json().catch(() => ({})) };
}
