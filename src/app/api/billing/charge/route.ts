import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';

export async function POST(req: Request) {
  try {
    const { paymentKey, orderId, amount, companyCode } = await req.json();

    if (!paymentKey || !orderId || !amount || !companyCode) {
      return NextResponse.json({ success: false, error: 'Missing required parameters' }, { status: 400 });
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
        companyCode 
      });
      
      // Increment AI Tokens (Assuming 1 KRW = 10 Tokens for example)
      const companyRef = adminDb.collection('Companies').doc(companyCode);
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
