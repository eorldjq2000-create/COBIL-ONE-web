import type { PoolClient } from 'pg';
import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import {
  getMemberPermissions,
  memberPermissionsSchema,
  putMemberPermissions,
} from '@/server/members/permissions';

export const runtime = 'nodejs';

const putPermissionsWithBranchesSchema = memberPermissionsSchema
  .extend({
    allowedBranches: z.array(z.string().trim().min(1)).nullable().optional(),
  })
  .strict();

async function readAllowedBranches(
  client: PoolClient,
  companyId: string,
  targetMemberId: string,
): Promise<string[]> {
  const { rows } = await client.query<{ name: string }>(
    `SELECT b.name
     FROM app.member_allowed_branch mab
     JOIN app.branch b ON b.company_id = mab.company_id AND b.id = mab.branch_id
     WHERE mab.company_id = $1 AND mab.member_id = $2 AND b.status = 'ACTIVE'
     ORDER BY b.code, b.id`,
    [companyId, targetMemberId],
  );
  return rows.map((r) => r.name);
}

async function replaceAllowedBranches(
  client: PoolClient,
  companyId: string,
  targetMemberId: string,
  requested: string[],
): Promise<void> {
  const uniqueRequested = [...new Set(requested)];
  let resolvedIds: string[] = [];
  if (uniqueRequested.length > 0) {
    const { rows: activeBranches } = await client.query<{ id: string; name: string }>(
      `SELECT id, name FROM app.branch WHERE company_id = $1 AND status = 'ACTIVE'`,
      [companyId],
    );
    const byId = new Map(activeBranches.map((b) => [b.id, b.id]));
    const byName = new Map(activeBranches.map((b) => [b.name, b.id]));
    resolvedIds = uniqueRequested.map((entry) => {
      const id = byId.get(entry) ?? byName.get(entry);
      if (!id) {
        throw new HttpError(400, 'INVALID_BRANCH', '유효하지 않거나 비활성 지점이 포함되어 있습니다');
      }
      return id;
    });
    resolvedIds = [...new Set(resolvedIds)];
  }
  await client.query(
    `DELETE FROM app.member_allowed_branch WHERE company_id = $1 AND member_id = $2`,
    [companyId, targetMemberId],
  );
  if (resolvedIds.length > 0) {
    await client.query(
      `INSERT INTO app.member_allowed_branch (company_id, member_id, branch_id)
       SELECT $1, $2, unnest($3::uuid[])
       ON CONFLICT DO NOTHING`,
      [companyId, targetMemberId, resolvedIds],
    );
  }
}

const getHandler = defineRoute({
  method: 'GET',
  readOnly: true,
  action: 'read',
  resourceType: 'membership',
  requireMfa: true,
  handler: async ({ client, companyId, memberId, params }) => {
    const base = await getMemberPermissions(client, companyId, memberId, params.memberId);
    const allowedBranches = await readAllowedBranches(client, companyId, base.member_id);
    return { ...base, allowedBranches };
  },
});

const putHandler = defineRoute({
  method: 'PUT',
  action: 'manage',
  resourceType: 'membership',
  requireMfa: true,
  schema: putPermissionsWithBranchesSchema,
  successStatus: 200,
  handler: async ({ client, companyId, memberId, params, input }) => {
    const { allowedBranches: requestedBranches, ...permInput } = input;
    const base = await putMemberPermissions(client, companyId, memberId, params.memberId, permInput);
    if (requestedBranches !== undefined) {
      await replaceAllowedBranches(client, companyId, base.member_id, requestedBranches ?? []);
    }
    const allowedBranches = await readAllowedBranches(client, companyId, base.member_id);
    return { ...base, allowedBranches };
  },
});

export async function GET(req: Request, { params }: { params: Promise<{ memberId: string }> }) {
  return getHandler(req, { params: await params });
}

export async function PUT(req: Request, { params }: { params: Promise<{ memberId: string }> }) {
  return putHandler(req, { params: await params });
}
