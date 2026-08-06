import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyUser } from '@/lib/api-auth';

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ success: false, error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const userCompanyCode = authResult.userData.company_code;

    const { paymentKey, orderId, amount, company_code } = await req.json();

    const targetCompanyCode = company_code || userCompanyCode;

    if (!paymentKey || !orderId || !amount || !targetCompanyCode) {
      return NextResponse.json({ success: false, error: 'Missing required parameters' }, { status: 400 });
    }

    if (userCompanyCode !== targetCompanyCode) {
      return NextResponse.json({ success: false, error: '🚨 [보안 거부] 타사 결제 충전 처리 권한이 없습니다.' }, { status: 403 });
    }

    // 1. UUID-based Idempotency Check (Firestore 'ProcessedPayments')
    const txRef = adminDb.collection('ProcessedPayments').doc(orderId);
    const txDoc = await txRef.get();
    
    if (txDoc.exists) {
      // Idempotent return for already processed transactions
      return NextResponse.json({ success: true, message: 'Already processed (idempotency hit)' });
    }

    // 2. Cross-check payment with PG (PortOne V2) to prevent tampering
    let pgValidationPassed = false;
    if (process.env.ENABLE_REAL_PG_CHECK === 'true') {
      const portoneSecret = process.env.PORTONE_API_SECRET;
      if (!portoneSecret) {
         return NextResponse.json({ success: false, error: 'PortOne Secret is not configured.' }, { status: 500 });
      }

      try {
        const pgRes = await fetch(`https://api.portone.io/payments/${encodeURIComponent(paymentKey)}`, {
          headers: { Authorization: `PortOne ${portoneSecret}` }
        });
        
        if (!pgRes.ok) {
           const errorData = await pgRes.json().catch(() => ({}));
           console.error('PortOne API Error:', errorData);
           return NextResponse.json({ success: false, error: 'Failed to verify payment with PG.' }, { status: 400 });
        }
        
        const payment = await pgRes.json();
        
        if (payment.amount?.total === amount && payment.status === 'PAID') {
           pgValidationPassed = true;
        } else {
           console.warn('Payment tampering detected or status not PAID:', payment);
        }
      } catch (err) {
        console.error('Network error reaching PortOne API:', err);
        return NextResponse.json({ success: false, error: 'Network error verifying payment.' }, { status: 502 });
      }
    } else {
      // Mock validation when ENABLE_REAL_PG_CHECK is false or undefined
      pgValidationPassed = true;
    }

    if (!pgValidationPassed) {
       return NextResponse.json({ success: false, error: 'Payment tampering detected or payment not complete' }, { status: 400 });
    }

    // 3. Server-side Transaction (Atomic)
    await adminDb.runTransaction(async (t) => {
      // Mark as processed
      // KST Timezone adjustment (UTC + 9 hours)
      const now = new Date();
      const kstOffset = 9 * 60 * 60 * 1000;
      const kstDate = new Date(now.getTime() + kstOffset);
      
      t.set(txRef, { 
        paymentKey,
        processedAt: kstDate.toISOString().replace('Z', '+09:00'),
        amount,
        company_code: targetCompanyCode 
      });
      
      // Increment AI Tokens (Assuming 1 KRW = 10 Tokens for example)
      const companyRef = adminDb.collection('Companies').doc(targetCompanyCode);
      const incrementValue = amount * 10;
      // Ensure we use t.set with { merge: true } to prevent crash if company doc doesn't exist
      t.set(companyRef, {
        aiTokens: FieldValue.increment(incrementValue)
      }, { merge: true });
    });

    return NextResponse.json({ success: true, tokensAdded: amount * 10 });

  } catch (error: any) {
    console.error('Payment processing error:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
