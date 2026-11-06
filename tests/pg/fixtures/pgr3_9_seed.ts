import { Client } from 'pg';
import crypto from 'node:crypto';
import type { SeedData } from './seed';
import { registerResources, getResource } from '../../../src/server/resources';
import { subscriptionaiportalResources } from '../../../src/server/resources/domains/subscription_ai_portal';

let registered = false;

export function ensurePgr39Registered() {
  if (!registered) {
    if (!getResource('billing-accounts')) {
      registerResources(subscriptionaiportalResources);
    }
    registered = true;
  }
}

export interface Pgr39Seed {
  aiPolicyId: string;
  ediPartnerId: string;
  portalPrincipalId: string;
}

export async function seedPgr39Data(
  client: Client,
  seed: SeedData
): Promise<Pgr39Seed> {
  const actions = ['create', 'read', 'update', 'cancel', 'approve'];
  const rTypes = subscriptionaiportalResources.map((r) => r.resourceType);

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

  const aiPolicyId = crypto.randomUUID();
  await client.query(
    `INSERT INTO app.ai_policy (
      id, company_id, version_no, opted_in, save_prompt, valid_from, created_by
    ) VALUES ($1, $2, 1, true, false, clock_timestamp(), $3)`,
    [aiPolicyId, seed.companyAId, seed.memberAId]
  );

  const ediPartnerId = crypto.randomUUID();
  await client.query(
    `INSERT INTO app.edi_partner (
      id, company_id, party_id, partner_code, schema_version, status, created_by
    ) VALUES ($1, $2, $3, 'EDI-P-01', '1.0', 'ACTIVE', $4)`,
    [ediPartnerId, seed.companyAId, seed.partyId, seed.memberAId]
  );

  const portalPrincipalId = crypto.randomUUID();
  await client.query(
    `INSERT INTO app.portal_principal (
      id, company_id, party_id, status, created_by
    ) VALUES ($1, $2, $3, 'ACTIVE', $4)`,
    [portalPrincipalId, seed.companyAId, seed.partyId, seed.memberAId]
  );

  return { aiPolicyId, ediPartnerId, portalPrincipalId };
}
