import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { quoteRefund } from '@/lib/tokens/tokenPolicy';
import { toKstDateString } from '@/lib/kst';

// SPEC §5-1: GET /api/ai/tokens — 설정 화면 묶음 표
// 권한: 전 직원 조회 가능, 견적·결제액은 대표(role==='master')에게만
export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { company_code, role } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 400 });
    }

    const isMaster = role === 'master';
    const db = getAdminDb();
    const now = new Date();

    const companyRef = db.collection('Companies').doc(company_code);
    const companySnap = await companyRef.get();
    if (!companySnap.exists) {
      return NextResponse.json({ error: 'Company not found' }, { status: 404 });
    }
    const company = companySnap.data()!;

    // 이관 전 회사: migrated:false, lots:[]
    const migrated = Boolean(company.token_lots_migrated_at);
    if (!migrated) {
      const balance = typeof company.ai_token_balance === 'number' ? company.ai_token_balance : 10000;
      return NextResponse.json({
        migrated: false,
        contract_mode: company.token_contract_mode || 'STANDARD',
        balance,
        totals: { paid: 0, bonus: 0 },
        next_expiry: null,
        lots: [],
      });
    }

    const contractMode: 'STANDARD' | 'INVOICED' = company.token_contract_mode === 'INVOICED' ? 'INVOICED' : 'STANDARD';

    // 묶음 조회: orderBy purchased_at desc, limit 100
    const lotsSnap = await companyRef
      .collection('TokenLots')
      .orderBy('purchased_at', 'desc')
      .limit(100)
      .get();

    // 대표: 환불 요청 목록 조회
    const refundRequestsMap = new Map<string, any>();
    if (isMaster) {
      const reqSnap = await db
        .collection('TokenRefundRequests')
        .where('company_code', '==', company_code)
        .get();
      for (const doc of reqSnap.docs) {
        const d = doc.data();
        refundRequestsMap.set(d.lot_id, d);
      }
    }

    const lots: any[] = [];
    let totalPaid = 0;
    let totalBonus = 0;
    let nextExpiry: { date: string; tokens: number } | null = null;

    for (const doc of lotsSnap.docs) {
      const lot: any = { id: doc.id, ...doc.data() };
      const purchasedOn = toDateStr(lot.purchased_at);
      const expiresOn = lot.expires_at ? toDateStr(lot.expires_at) : null;

      if (lot.status === 'ACTIVE' || lot.status === 'DEPLETED' || lot.status === 'REFUND_PENDING') {
        if (lot.kind === 'PAID') totalPaid += lot.remaining || 0;
        else totalBonus += lot.remaining || 0;
      }

      if (lot.status === 'ACTIVE' && lot.remaining > 0 && lot.expires_at) {
        const expD = toDateObj(lot.expires_at);
        if (expD && expD > now) {
          if (!nextExpiry || expD < new Date(nextExpiry.date)) {
            nextExpiry = { date: toDateStr(lot.expires_at)!, tokens: lot.remaining };
          }
        }
      }

      const lotOut: any = {
        id: lot.id,
        kind: lot.kind,
        source: lot.source,
        granted: lot.granted,
        remaining: lot.remaining,
        status: lot.status,
        purchased_on: purchasedOn,
        expires_on: expiresOn,
      };

      if (isMaster) {
        lotOut.paid_won = lot.paid_won ?? undefined;
        const refundReq = refundRequestsMap.get(lot.id);
        const quote = quoteRefund(lot, now);
        if (contractMode === 'INVOICED') {
          lotOut.refund = { eligible: false, reason: 'CONTRACT_TERMS' };
        } else if (refundReq && (refundReq.status === 'REQUESTED' || refundReq.status === 'PG_REQUESTED')) {
          lotOut.refund = {
            eligible: false,
            rule: refundReq.rule,
            quote_won: refundReq.quote_won,
            request: {
              status: refundReq.status,
              quote_won: refundReq.quote_won,
              requested_at: toDateObj(refundReq.requested_at)?.toISOString() || undefined,
            },
          };
        } else if (quote.eligible) {
          lotOut.refund = {
            eligible: true,
            rule: quote.rule,
            quote_won: quote.won,
            ...(refundReq ? {
              request: {
                status: refundReq.status,
                quote_won: refundReq.quote_won,
                requested_at: toDateObj(refundReq.requested_at)?.toISOString() || undefined,
              },
            } : {}),
          };
        } else {
          lotOut.refund = { eligible: false, reason: quote.code };
        }
      }

      lots.push(lotOut);
    }

    const balance = typeof company.ai_token_balance === 'number' ? company.ai_token_balance : (totalPaid + totalBonus);

    return NextResponse.json({
      migrated: true,
      contract_mode: contractMode,
      balance,
      totals: { paid: totalPaid, bonus: totalBonus },
      next_expiry: nextExpiry,
      lots,
    });
  } catch (err) {
    console.error('GET /api/ai/tokens error:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

function toDateStr(d: any): string | null {
  if (!d) return null;
  const dt = d instanceof Date ? d : d.toDate?.();
  return dt ? toKstDateString(dt) : null;
}

function toDateObj(d: any): Date | null {
  if (!d) return null;
  return d instanceof Date ? d : (d.toDate?.() || null);
}
