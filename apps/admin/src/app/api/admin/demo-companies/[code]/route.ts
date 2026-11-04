import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';
import { resetDemoCompany, assertIsDemoCompany } from '../../../../../../../../src/lib/demo/demoCompanyService';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface RouteContext {
  params: Promise<{ code: string }> | { code: string };
}

export async function POST(request: NextRequest, context: RouteContext) {
  let adminSession;
  try {
    adminSession = await verifyAdmin(request);
  } catch (caught) {
    const msg = String(caught);
    const status = msg.includes('AUTH_FORBIDDEN') ? 403 : msg.includes('AUTH') ? 401 : 500;
    return createErrorResponse(msg, status);
  }

  const { code } = await Promise.resolve(context.params);
  if (!code || !code.startsWith('DEMO-')) {
    return createErrorResponse('INVALID_REQUEST: Reset is only permitted for DEMO- companies.', 400);
  }

  const rateLimit = await checkRateLimit(`admin_demo_reset_${adminSession.uid}`, 20, 3600);
  if (!rateLimit.success) {
    return createErrorResponse('RATE_LIMIT_EXCEEDED: Reset limit exceeded.', 429);
  }

  try {
    await resetDemoCompany(code);

    await logAuditEvent('RESET_DEMO_COMPANY', adminSession, {
      company_code: code,
    });

    return NextResponse.json({ success: true, company_code: code });
  } catch (caught) {
    return createErrorResponse(String(caught), 500);
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  let adminSession;
  try {
    adminSession = await verifyAdmin(request);
  } catch (caught) {
    const msg = String(caught);
    const status = msg.includes('AUTH_FORBIDDEN') ? 403 : msg.includes('AUTH') ? 401 : 500;
    return createErrorResponse(msg, status);
  }

  const { code } = await Promise.resolve(context.params);
  if (!code || !code.startsWith('DEMO-')) {
    return createErrorResponse('INVALID_REQUEST: Purge/Expire is only permitted for DEMO- companies.', 400);
  }

  const rateLimit = await checkRateLimit(`admin_demo_del_${adminSession.uid}`, 20, 3600);
  if (!rateLimit.success) {
    return createErrorResponse('RATE_LIMIT_EXCEEDED: Delete limit exceeded.', 429);
  }

  try {
    await assertIsDemoCompany(code, adminDb);

    await adminDb.collection('Companies').doc(code).set({
      demo_expires_at: new Date(0).toISOString(),
      status: 'EXPIRED',
    }, { merge: true });

    await logAuditEvent('EXPIRE_DEMO_COMPANY', adminSession, {
      company_code: code,
    });

    return NextResponse.json({ success: true, company_code: code, expired: true });
  } catch (caught) {
    return createErrorResponse(String(caught), 500);
  }
}
