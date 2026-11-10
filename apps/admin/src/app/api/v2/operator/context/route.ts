import { NextResponse } from 'next/server';
import type { PoolClient } from 'pg';
import { authenticateOperator, OperatorError, UUID, getAdminPool } from '../../../../../server/operatorAuth';
import { recordOperatorAudit } from '../../../../../server/operatorAudit';
import { companySchema, noStore } from '../../../../../lib/auth/operatorProfile';
import { createErrorResponse } from '../../../../../lib/auth/verifyAdmin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  let client: PoolClient | undefined;
  try {
    const session = await authenticateOperator(req);
    const params = new URL(req.url).searchParams;
    const ids = params.getAll('companyId');
    if (ids.length !== 1 || !UUID.test(ids[0]) || [...params.keys()].some((key) => key !== 'companyId')) {
      throw new OperatorError(400, 'INVALID_REQUEST');
    }
    client = await getAdminPool().connect();
    await client.query('BEGIN');
    // C-U가 통합하는 제한 함수가 ACTIVE 운영자를 다시 검사한다. 고객 RLS는 열지 않는다.
    const result = await client.query('SELECT app.operator_company_context($1::uuid, $2::uuid) AS company', [session.uid, ids[0]]);
    const row = result.rows[0]?.company;
    if (!row) throw new OperatorError(404, 'COMPANY_NOT_FOUND');
    const company = companySchema.parse(row);
    if (company.id.toLowerCase() !== ids[0].toLowerCase()) throw new OperatorError(503, 'AUTH_UNAVAILABLE');
    if (!await recordOperatorAudit(client, session.operatorId!, company.id, 'OPERATOR_CONTEXT', true)) {
      throw new OperatorError(503, 'AUDIT_UNAVAILABLE');
    }
    await client.query('COMMIT');
    return NextResponse.json({ companyId: company.id, company }, { headers: noStore });
  } catch (error) {
    await client?.query('ROLLBACK').catch(() => {});
    return createErrorResponse(error instanceof OperatorError ? error : new OperatorError(503, 'AUTH_UNAVAILABLE'), 503);
  } finally { client?.release(); }
}
