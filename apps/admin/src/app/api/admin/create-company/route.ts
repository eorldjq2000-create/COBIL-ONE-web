import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';
import { FieldValue } from 'firebase-admin/firestore';
import { DEFAULT_AI_TOKEN_BALANCE } from '@/lib/aiTokenDefaults';
import { expiresAtFor } from '@/lib/tokens/tokenLots';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  let adminSession;
  try {
    adminSession = await verifyAdmin(request);
  } catch (err: any) {
    const msg = err.message || 'AUTH_FAILED';
    const status = msg.includes('AUTH_FORBIDDEN') ? 403 : msg.includes('AUTH') ? 401 : 500;
    return createErrorResponse(msg, status);
  }

  const rateLimit = await checkRateLimit(`admin_create_company_${adminSession.uid}`, 20, 3600);
  if (!rateLimit.success) {
    return NextResponse.json(
      {
        error: 'RATE_LIMIT_EXCEEDED: Too many requests. Company creation limit exceeded.',
        limit: rateLimit.limit,
        remaining: rateLimit.remaining,
        reset: rateLimit.reset,
      },
      { status: 429 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const { userId, userEmail, companyName, companyCode } = body;

    if (!userId || !companyName || !companyCode) {
      return createErrorResponse('INVALID_REQUEST: Missing required fields (userId, companyName, companyCode).', 400);
    }

    const companyRef = adminDb.collection('Companies').doc(companyCode);
    const userRef = adminDb.collection('Users').doc(userId);

    await adminDb.runTransaction(async (transaction) => {
      const companyDoc = await transaction.get(companyRef);
      if (companyDoc.exists) {
        throw new Error('COMPANY_ALREADY_EXISTS');
      }

      transaction.set(companyRef, {
        company_name: companyName,
        master_uid: userId,
        master_email: userEmail || '',
        planType: 'FREE',
        subscriptionStatus: 'EXPIRED',
        maxStaff: 1,
        ai_token_balance: DEFAULT_AI_TOKEN_BALANCE,
        token_lots_migrated_at: FieldValue.serverTimestamp(),
        created_at: FieldValue.serverTimestamp(),
      });

      const lotRef = companyRef.collection('TokenLots').doc('SIGNUP');
      const now = new Date();
      const expiresAt = expiresAtFor('BONUS', now);

      transaction.set(lotRef, {
        kind: 'BONUS',
        source: 'SIGNUP',
        granted: DEFAULT_AI_TOKEN_BALANCE,
        remaining: DEFAULT_AI_TOKEN_BALANCE,
        paid_won: null,
        unit_price_won: null,
        purchased_at: FieldValue.serverTimestamp(),
        expires_at: expiresAt,
        payment_id: null,
        status: 'ACTIVE',
        notice_sent_at: null,
        created_at: FieldValue.serverTimestamp(),
        updated_at: FieldValue.serverTimestamp(),
      });

      const ledgerRef = companyRef.collection('CoinTransactions').doc();
      transaction.set(ledgerRef, {
        type: 'SIGNUP',
        amount: DEFAULT_AI_TOKEN_BALANCE,
        status: 'COMPLETED',
        description: '회원가입 기본 토큰',
        uid: userId,
        allocations: [{ lot_id: 'SIGNUP', kind: 'BONUS', amount: DEFAULT_AI_TOKEN_BALANCE }],
        balance_after: DEFAULT_AI_TOKEN_BALANCE,
        created_at: FieldValue.serverTimestamp(),
      });

      transaction.update(userRef, {
        company_code: companyCode,
        company_name: companyName,
        role: 'master',
        planType: 'FREE',
        subscriptionStatus: 'EXPIRED',
        permission_level: 99,
        rank: '대표',
        maxStaff: 1,
      });
    });

    await logAuditEvent('CREATE_COMPANY', adminSession, {
      companyCode,
      companyName,
      userId,
    });

    return NextResponse.json({ success: true, companyCode });
  } catch (error: any) {
    if (error.message === 'COMPANY_ALREADY_EXISTS') {
      return createErrorResponse('CONFLICT: Company code already exists.', 409);
    }
    console.error('API Error creating company:', error);
    return createErrorResponse(error.message || 'Failed to create company', 500);
  }
}
