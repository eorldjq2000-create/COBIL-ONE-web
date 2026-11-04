import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';
import { createDemoCompany } from '../../../../../../../src/lib/demo/demoCompanyService';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  let adminSession;
  try {
    adminSession = await verifyAdmin(request);
  } catch (caught) {
    const msg = String(caught);
    const status = msg.includes('AUTH_FORBIDDEN') ? 403 : msg.includes('AUTH') ? 401 : 500;
    return createErrorResponse(msg, status);
  }

  try {
    const snap = await adminDb.collection('Companies').where('isDemoMode', '==', true).get();
    const demoCompanies = snap.docs
      .filter((d) => d.id.startsWith('DEMO-'))
      .map((d) => {
        const data = d.data();
        return {
          company_code: d.id,
          company_name: data.company_name || d.id,
          isDemoMode: Boolean(data.isDemoMode),
          subscriptionStatus: data.subscriptionStatus || 'TRIAL',
          demo_expires_at: data.demo_expires_at || null,
          created_at: data.created_at || null,
          status: data.status || 'ACTIVE',
        };
      });

    return NextResponse.json({ success: true, companies: demoCompanies });
  } catch (caught) {
    return createErrorResponse(String(caught), 500);
  }
}

export async function POST(request: NextRequest) {
  let adminSession;
  try {
    adminSession = await verifyAdmin(request);
  } catch (caught) {
    const msg = String(caught);
    const status = msg.includes('AUTH_FORBIDDEN') ? 403 : msg.includes('AUTH') ? 401 : 500;
    return createErrorResponse(msg, status);
  }

  const rateLimit = await checkRateLimit(`admin_demo_co_${adminSession.uid}`, 30, 3600);
  if (!rateLimit.success) {
    return createErrorResponse('RATE_LIMIT_EXCEEDED: Demo company creation limit exceeded.', 429);
  }

  try {
    const body = await request.json().catch(() => ({}));
    const { template, label } = body;

    const result = await createDemoCompany({
      template,
      label,
      adminUid: adminSession.uid,
    });
    const targetCode = result.company_code;

    await logAuditEvent('CREATE_DEMO_COMPANY', adminSession, {
      company_code: targetCode,
      company_name: result.companyName,
    });

    return NextResponse.json({
      success: true,
      company_code: targetCode,
      company_name: result.companyName,
      accounts: result.accounts,
      expiresAt: result.expiresAt,
    }, { status: 201 });
  } catch (caught) {
    return createErrorResponse(String(caught), 500);
  }
}
