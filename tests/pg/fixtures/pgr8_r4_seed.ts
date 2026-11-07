import { Client } from 'pg';
import crypto from 'node:crypto';
import type { SeedData } from './seed';

export interface Pgr8R4Seed {
  ediPartnerId: string;
}

export async function seedPgr8R4Data(
  client: Client,
  seed: SeedData
): Promise<Pgr8R4Seed> {
  const actions = ['create', 'read', 'update', 'cancel', 'approve'];
  const rTypes = [
    'edi_partner',
    'privacy_request',
    'support_access',
  ];

  for (const rt of rTypes) {
    for (const act of actions) {
      await client.query(
        `INSERT INTO app.permission_grant (
          id, company_id, member_id, action, resource_type, scope_type, valid_from
        ) VALUES ($1, $2, $3, $4, $5, 'COMPANY', clock_timestamp() - interval '1 hour')
        ON CONFLICT DO NOTHING`,
        [crypto.randomUUID(), seed.companyAId, seed.memberAId, act, rt]
      );
    }
  }

  const ediPartnerId = crypto.randomUUID();
  await client.query(
    `INSERT INTO app.edi_partner (
      id, company_id, party_id, partner_code, schema_version, status, created_by
    ) VALUES ($1, $2, $3, 'EDI-P-R4-01', '1.0', 'ACTIVE', $4)`,
    [ediPartnerId, seed.companyAId, seed.partyId, seed.memberAId]
  );

  return { ediPartnerId };
}
