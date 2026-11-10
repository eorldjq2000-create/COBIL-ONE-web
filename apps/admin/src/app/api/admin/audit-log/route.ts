import { NextResponse } from 'next/server';
import type { PoolClient } from 'pg';
import { getAdminPool, OperatorError, UUID } from '@/server/operatorAuth';
import { verifyAdmin, createErrorResponse } from '@/lib/auth/verifyAdmin';
import { recordOperatorAuditTarget, searchOperatorAudit } from '@/server/operatorAudit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  let client: PoolClient | undefined;
  try {
    const adminSession = await verifyAdmin(req);

    const url = new URL(req.url);
    const before = url.searchParams.get('before') || null;
    const beforeId = url.searchParams.get('beforeId') || null;
    const limitParam = url.searchParams.get('limit');
    const limit = limitParam ? parseInt(limitParam, 10) : null;
    const companyId = url.searchParams.get('companyId') || null;

    client = await getAdminPool().connect();
    await client.query('BEGIN');

    const rows = await searchOperatorAudit(client, {
      authUserId: adminSession.uid,
      before,
      beforeId,
      limit,
      companyId,
    });

    const recorded = await recordOperatorAuditTarget(client, {
      operatorId: adminSession.operatorId ?? null,
      companyId: null,
      action: 'AUDIT_LOG_READ',
      succeeded: true,
      targetType: 'operator_audit',
      targetId: null,
      details: null,
    });

    if (!recorded) {
      await client.query('ROLLBACK');
      throw new OperatorError(503, 'AUDIT_UNAVAILABLE');
    }

    await client.query('COMMIT');

    const effectiveLimit = limit && !isNaN(limit) ? Math.min(Math.max(limit, 1), 200) : 100;
    const next = rows.length >= effectiveLimit ? {
      before: rows[rows.length - 1].created_at,
      beforeId: rows[rows.length - 1].id,
    } : null;

    return NextResponse.json(
      { rows, next },
      { headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } },
    );
  } catch (error: any) {
    await client?.query('ROLLBACK').catch(() => {});
    if (error instanceof OperatorError) {
      return createErrorResponse(error, error.status);
    }
    const message = error?.message || 'REQUEST_FAILED';
    const status = error?.status || (message.includes('AUTH_FORBIDDEN') ? 403 : message.includes('AUTH') ? 401 : 500);
    return createErrorResponse(message, status);
  } finally {
    client?.release();
  }
}

export async function POST(req: Request) {
  let client: PoolClient | undefined;
  try {
    const adminSession = await verifyAdmin(req);

    const body = await req.json();
    const rawAction = body.actionType || body.action_type;
    const targetId = body.targetId ?? body.target_id ?? null;
    const details = body.details ?? null;
    const companyId = body.companyId ?? body.company_id ?? null;
    const targetType = body.targetType ?? body.target_type ?? null;

    if (!rawAction || typeof rawAction !== 'string') {
      return createErrorResponse('INVALID_REQUEST: actionType is required.', 400);
    }

    const action = rawAction.trim().toUpperCase().replace(/[-\s]+/g, '_');
    if (!/^[A-Z][A-Z0-9_]{0,79}$/.test(action)) {
      return createErrorResponse('INVALID_REQUEST: invalid action format', 400);
    }

    client = await getAdminPool().connect();
    await client.query('BEGIN');

    const recorded = await recordOperatorAuditTarget(client, {
      operatorId: adminSession.operatorId ?? null,
      companyId: companyId && UUID.test(companyId) ? companyId : null,
      action,
      succeeded: true,
      targetType: targetType ? String(targetType) : null,
      targetId: targetId ? String(targetId) : null,
      details: details ? String(details) : null,
    });

    if (!recorded) {
      await client.query('ROLLBACK');
      return createErrorResponse('AUDIT_LOG_FAILED', 400);
    }

    await client.query('COMMIT');
    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    await client?.query('ROLLBACK').catch(() => {});
    if (error instanceof OperatorError) {
      return createErrorResponse(error, error.status);
    }
    const message = error?.message || 'AUDIT_LOG_FAILED';
    const status = error?.status || (message.includes('AUTH_FORBIDDEN') ? 403 : message.includes('AUTH') ? 401 : 400);
    return createErrorResponse(message, status);
  } finally {
    client?.release();
  }
}
