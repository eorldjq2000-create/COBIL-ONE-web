import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse } from '@/lib/auth/verifyAdmin';
import { maskEmail, maskName } from '@/components/companies/overview/overviewUtils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function fetchCard<T>(fn: () => Promise<T>): Promise<{ data?: T; error?: string }> {
  try {
    return { data: await fn() };
  } catch {
    return { error: 'LOAD_FAILED' };
  }
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  try {
    await verifyAdmin(request);
  } catch (caught: any) {
    const isForbidden = String(caught).includes('AUTH_FORBIDDEN');
    return createErrorResponse(isForbidden ? '권한이 없습니다.' : '인증에 실패했습니다.', isForbidden ? 403 : 401);
  }

  const { code } = await params;
  if (!code || typeof code !== 'string') {
    return createErrorResponse('INVALID_REQUEST: Company code is required.', 400);
  }

  try {
    const compRef = adminDb.collection('Companies').doc(code);

    const [subRes, payRes, tokenRes, ticketRes, errRes, accessRes, integRes, notesRes] = await Promise.all([
      fetchCard(async () => {
        const snap = await compRef.get();
        if (!snap.exists) return null;
        const d = snap.data() || {};
        return {
          subscriptionStatus: d.subscriptionStatus || 'TRIAL',
          planType: d.planType || 'FREE',
          subscription_end_date: d.subscription_end_date || null,
          trial_ends_at: d.trial_ends_at || null,
          activeModules: Array.isArray(d.activeModules) ? d.activeModules : [],
          maxStaff: d.maxStaff || d.maxUsers || 5,
          company_name: d.company_name || code,
        };
      }),
      fetchCard(async () => {
        const [paySnap, subRefSnap, tokRefSnap] = await Promise.all([
          adminDb.collection('payments').where('company_code', '==', code).limit(10).get(),
          adminDb.collection('SubscriptionRefundRequests').where('company_code', '==', code).limit(5).get(),
          adminDb.collection('TokenRefundRequests').where('company_code', '==', code).limit(5).get(),
        ]);
        const payments = paySnap.docs.map((d) => ({
          id: d.id,
          payment_id: d.data().payment_id || d.id,
          amount: d.data().amount || 0,
          purchased_modules: d.data().purchased_modules || [],
          buyer_type: d.data().buyer_type || 'COMPANY',
          paid_at: d.data().paid_at || d.data().created_at || null,
          status: d.data().status || 'success',
        }));
        const subscriptionRefunds = subRefSnap.docs.map((d) => ({
          id: d.id,
          payment_id: d.data().payment_id || d.id,
          amount: d.data().amount || 0,
          status: d.data().status || 'REQUESTED',
          requested_at: d.data().requested_at || null,
          type: 'subscription' as const,
        }));
        const tokenRefunds = tokRefSnap.docs.map((d) => ({
          id: d.id,
          payment_id: d.data().payment_id || d.id,
          quote_won: d.data().quote_won || 0,
          tokens: d.data().tokens || 0,
          status: d.data().status || 'REQUESTED',
          requested_at: d.data().requested_at || null,
          type: 'token' as const,
        }));
        return { payments, subscriptionRefunds, tokenRefunds };
      }),
      fetchCard(async () => {
        const [lotsSnap, coinsSnap, pricingSnap] = await Promise.all([
          compRef.collection('TokenLots').limit(10).get(),
          compRef.collection('CoinTransactions').limit(10).get(),
          adminDb.collection('SystemConfig').doc('UsagePricing').get().catch(() => null),
        ]);
        const tokenLots = lotsSnap.docs.map((d) => ({
          id: d.id,
          kind: d.data().kind || 'PAID',
          source: d.data().source || 'PURCHASE',
          granted: d.data().granted || 0,
          remaining: d.data().remaining || 0,
          status: d.data().status || 'ACTIVE',
          expires_at: d.data().expires_at || null,
        }));
        const transactions = coinsSnap.docs.map((d) => ({
          id: d.id,
          type: d.data().type || 'USE',
          amount: d.data().amount || 0,
          description: d.data().description || '',
          created_at: d.data().created_at || null,
        }));
        return { tokenLots, transactions, pricing: pricingSnap?.data() || null };
      }),
      fetchCard(async () => {
        const snap = await adminDb.collection('SupportTickets').where('company_code', '==', code).limit(5).get();
        return snap.docs.map((d) => ({
          id: d.id,
          title: d.data().title || '(제목 없음)',
          status: d.data().status || 'open',
          created_at: d.data().created_at || null,
          reply: d.data().reply || null,
          replied_at: d.data().replied_at || null,
          user_email_masked: maskEmail(d.data().email),
        }));
      }),
      fetchCard(async () => {
        const snap = await adminDb.collection('SystemLogs').where('company_code', '==', code).limit(10).get();
        return snap.docs.map((d) => ({
          id: d.id,
          message: d.data().message || d.data().error || '오류 발생',
          url: d.data().url || '',
          count: d.data().count || 1,
          last_seen_at: d.data().last_seen_at || d.data().created_at || null,
        }));
      }),
      fetchCard(async () => {
        const snap = await compRef.collection('AccessLogs').limit(10).get();
        return snap.docs.map((d) => ({
          id: d.id,
          uid: d.data().uid || d.id,
          name_masked: maskName(d.data().name),
          role: d.data().role || 'user',
          count: typeof d.data().count === 'number' ? d.data().count : 1,
          last_at: d.data().last_at || null,
        }));
      }),
      fetchCard(async () => {
        const snap = await compRef.collection('Settings').doc('APIs').get();
        const d = snap.data() || {};
        return {
          ml_demand_sensing: Boolean(d.common_apis?.ml_demand_sensing?.enabled),
          dhl: { enabled: Boolean(d.carrier_apis?.dhl?.enabled), keyConfigured: Boolean(d.carrier_apis?.dhl?.api_key) },
          popbill: { enabled: Boolean(d.tax_apis?.popbill?.enabled), idConfigured: Boolean(d.tax_apis?.popbill?.id), keyConfigured: Boolean(d.tax_apis?.popbill?.auth_key) },
          codef: { enabled: Boolean(d.finance_apis?.codef?.enabled), clientIdConfigured: Boolean(d.finance_apis?.codef?.client_id) },
        };
      }),
      fetchCard(async () => {
        const snap = await compRef.collection('AdminNotes').orderBy('created_at', 'desc').limit(10).get();
        return snap.docs.map((d) => ({
          id: d.id,
          content: d.data().content || '',
          author_email: d.data().author_email || '',
          author_uid: d.data().author_uid || '',
          created_at: d.data().created_at || null,
        }));
      }),
    ]);

    return NextResponse.json({
      success: true,
      company_code: code,
      subscription: subRes,
      payments: payRes,
      usageTokens: tokenRes,
      supportTickets: ticketRes,
      errors: errRes,
      accessLogs: accessRes,
      integrations: integRes,
      notes: notesRes,
    });
  } catch {
    return createErrorResponse('서버 오류가 발생했습니다.', 500);
  }
}
