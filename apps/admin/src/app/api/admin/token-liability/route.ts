import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { TOKEN_LIABILITY_ALERT_WON } from '@/lib/tokens/tokenLots';
import { toKstDate, formatKstDate } from '@/lib/kst';

const THIRTY_SIX_HOURS_MS = 36 * 60 * 60 * 1000;

export async function GET(req: Request) {
  try {
    const adminSession = await verifyAdmin(req);
    const docRef = adminDb.collection('AdminMetrics').doc('token_liability');
    const snap = await docRef.get();

    if (!snap.exists) {
      return NextResponse.json({
        exists: false,
        paid_outstanding_won: 0,
        paid_outstanding_tokens: 0,
        paid_lots: 0,
        companies: 0,
        computed_at: null,
        run_date: null,
        threshold_won: TOKEN_LIABILITY_ALERT_WON,
        over: false,
        stale: false,
        empty: true,
      });
    }

    const data = snap.data() || {};
    const won = Number(data.paid_outstanding_won) || 0;
    const over = won >= TOKEN_LIABILITY_ALERT_WON;

    const computedDate = toKstDate(data.computed_at);
    const stale = !computedDate || (Date.now() - computedDate.getTime()) > THIRTY_SIX_HOURS_MS;

    const todayKst = formatKstDate(new Date());
    if (over && data.alerted_on !== todayKst) {
      await docRef.update({ alerted_on: todayKst });
      await logAuditEvent('TOKEN_LIABILITY_THRESHOLD', adminSession, {
        paid_outstanding_won: won,
        threshold_won: TOKEN_LIABILITY_ALERT_WON,
        run_date: data.run_date || todayKst,
        alerted_on: todayKst,
      });
    }

    const computedIso = computedDate ? computedDate.toISOString() : null;

    return NextResponse.json({
      ...data,
      threshold_won: TOKEN_LIABILITY_ALERT_WON,
      over,
      stale,
      computed_at: computedIso,
    });
  } catch (error: any) {
    const msg = error.message || 'AUTH_REQUIRED';
    const status = msg.includes('AUTH_FORBIDDEN') ? 403 : msg.includes('AUTH') ? 401 : 500;
    return createErrorResponse(status === 500 ? 'Internal server error' : msg, status);
  }
}
