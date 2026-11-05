import { NextRequest, NextResponse } from 'next/server';
import { adminDb, getAdminApp } from '@/lib/firebase-admin';
import { getAuth } from 'firebase-admin/auth';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';
import { resetDemoCredentials, assertIsDemoCompany } from '../../../../../../../../../src/lib/demo/demoCompanyService';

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

  if (!adminSession.superAdmin) {
    return createErrorResponse('AUTH_FORBIDDEN: Only superAdmin can reset demo credentials.', 403);
  }

  const { code } = await Promise.resolve(context.params);
  if (!code || !code.startsWith('DEMO-')) {
    return createErrorResponse('AUTH_FORBIDDEN: Reset is only permitted for DEMO- companies.', 403);
  }

  const rateLimit = await checkRateLimit(`admin_demo_reset_cred_${adminSession.uid}`, 20, 3600);
  if (!rateLimit.success) {
    return createErrorResponse('RATE_LIMIT_EXCEEDED: Reset credentials limit exceeded.', 429);
  }

  try {
    await assertIsDemoCompany(code, adminDb);
    const auth = getAuth(getAdminApp());
    const credentials = await resetDemoCredentials(code, { db: adminDb, auth });

    await logAuditEvent('RESET_DEMO_CREDENTIALS', adminSession, {
      company_code: code,
      account_count: credentials.length,
    });

    return NextResponse.json({
      success: true,
      company_code: code,
      credentials,
    });
  } catch (caught) {
    return createErrorResponse(String(caught), 500);
  }
}
