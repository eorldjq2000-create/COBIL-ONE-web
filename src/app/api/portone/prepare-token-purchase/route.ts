import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { FieldValue } from 'firebase-admin/firestore';
import { fetchTokenPricing, calculateTokenPurchaseAmount, TokenPricing } from './tokenPricing';

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const uid = authResult.uid;
    const company_code = authResult.userData.company_code;

    if (!uid || !company_code) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { paymentId, tokenAmount } = body || {};

    if (!paymentId || typeof paymentId !== 'string' || paymentId.trim() === '') {
      return NextResponse.json({ error: 'Missing required parameters' }, { status: 400 });
    }

    if (
      tokenAmount === undefined ||
      tokenAmount === null ||
      typeof tokenAmount === 'boolean'
    ) {
      return NextResponse.json({ error: 'Invalid token amount' }, { status: 400 });
    }

    const numTokenAmount = Number(tokenAmount);
    if (typeof numTokenAmount !== 'number' || Number.isNaN(numTokenAmount) || !Number.isInteger(numTokenAmount) || numTokenAmount <= 0) {
      return NextResponse.json({ error: 'Invalid token amount' }, { status: 400 });
    }

    let pricing: TokenPricing;
    try {
      pricing = await fetchTokenPricing(getAdminDb());
    } catch (err: any) {
      if (err.message === 'TOKEN_PRICING_UNAVAILABLE') {
        return NextResponse.json({ error: 'TOKEN_PRICING_UNAVAILABLE' }, { status: 503 });
      }
      throw err;
    }

    let calculatedAmount: number;
    try {
      calculatedAmount = calculateTokenPurchaseAmount(numTokenAmount, pricing);
    } catch (err: any) {
      return NextResponse.json({ error: err.message || 'Invalid token amount' }, { status: 400 });
    }

    const pendingRef = getAdminDb().collection('PendingPayments').doc(paymentId);
    const existingSnap = await pendingRef.get();
    if (existingSnap.exists) {
      const existingData = existingSnap.data();
      if (existingData && existingData.status && existingData.status !== 'PENDING') {
        return NextResponse.json({ error: 'Payment already processed' }, { status: 409 });
      }
    }

    await pendingRef.set({
      type: 'ai_token_purchase',
      paymentId,
      tokenAmount: numTokenAmount,
      amount: calculatedAmount,
      amount_source: 'server',
      unit_price: pricing.pricePerToken,
      uid,
      company_code,
      status: 'PENDING',
      created_at: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({ success: true, paymentId });
  } catch (error: any) {
    return apiError(error, '토큰 결제 준비 중 오류가 발생했습니다.', 500);
  }
}
