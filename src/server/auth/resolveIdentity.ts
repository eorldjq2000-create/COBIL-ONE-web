import { PoolClient } from 'pg';

export interface IdentityOperator {
  id: string;
  status: 'ACTIVE' | 'SUSPENDED';
}

export interface IdentityMembership {
  companyId: string;
  memberId: string;
  membershipId: string;
  status: string;
  validFrom: string;
  validTo: string | null;
}

export interface Identity {
  operator: IdentityOperator | null;
  memberships: IdentityMembership[];
}

export async function resolveIdentity(
  client: PoolClient,
  authUserId: string
): Promise<Identity> {
  const res = await client.query<{ identity: any }>(
    'SELECT app.resolve_identity($1::uuid) as identity',
    [authUserId]
  );

  const raw = res.rows[0]?.identity ?? { operator: null, memberships: [] };

  const operator: IdentityOperator | null = raw.operator
    ? {
        id: String(raw.operator.id),
        status: raw.operator.status as 'ACTIVE' | 'SUSPENDED',
      }
    : null;

  const rawMemberships = Array.isArray(raw.memberships) ? raw.memberships : [];
  const memberships: IdentityMembership[] = rawMemberships.map((m: any) => ({
    companyId: String(m.company_id),
    memberId: String(m.member_id),
    membershipId: String(m.membership_id),
    status: String(m.status),
    validFrom: String(m.valid_from),
    validTo: m.valid_to != null ? String(m.valid_to) : null,
  }));

  return {
    operator,
    memberships,
  };
}
