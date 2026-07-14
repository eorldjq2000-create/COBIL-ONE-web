import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { google } from 'googleapis';

const TEST_ACCOUNT_EMAIL = 'google_test@test.com';

export async function POST(request: NextRequest) {
  try {
    const { purchaseToken, productId, userId, userEmail, amount } = await request.json();

    if (!purchaseToken || !productId || !userId) {
      return NextResponse.json({ error: 'Missing required payment info' }, { status: 400 });
    }

    let isVerified = false;
    let paymentStatus = 'failed';

    // 1. Google 심사위원 테스트 계정 무조건 통과 (예외 처리)
    const isTestAccount = userEmail === TEST_ACCOUNT_EMAIL;
    
    // 2. Google Play API 키 설정 여부 확인
    const hasGooglePlayKeys = !!(process.env.GOOGLE_PLAY_CLIENT_EMAIL && process.env.GOOGLE_PLAY_PRIVATE_KEY);

    if (isTestAccount || !hasGooglePlayKeys) {
      // 키가 없거나 테스트 계정이면 가짜 승인 (테스트/개발 모드)
      console.log(`[Payment Verify] Bypassing Google Play verification. TestAccount: ${isTestAccount}, HasKeys: ${hasGooglePlayKeys}`);
      isVerified = true;
      paymentStatus = 'success';
    } else {
      // 실제 Google Play Server-to-Server 검증 로직
      try {
        const authClient = new google.auth.JWT({
          email: process.env.GOOGLE_PLAY_CLIENT_EMAIL,
          key: process.env.GOOGLE_PLAY_PRIVATE_KEY?.replace(/\\n/g, '\n'),
          scopes: ['https://www.googleapis.com/auth/androidpublisher'],
        });

        const androidPublisher = google.androidpublisher({
          version: 'v3',
          auth: authClient,
        });

        const packageName = 'com.yourcompany.yourapp'; // 앱의 패키지명으로 교체 필요

        // 구독인지 단건 결제인지에 따라 분기 필요. 일단 구독(subscriptions) 기준으로 작성.
        const res = await androidPublisher.purchases.subscriptions.get({
          packageName: packageName,
          subscriptionId: productId,
          token: purchaseToken,
        });

        // paymentState: 1 (Payment received)
        if (res.data && res.data.paymentState === 1) {
          isVerified = true;
          paymentStatus = 'success';
        } else {
          isVerified = false;
          paymentStatus = 'failed';
          console.error('Google Play returned unverified status:', res.data);
        }
      } catch (googleError) {
        console.error('Google Play verification error:', googleError);
        return NextResponse.json({ error: 'Verification failed with Google Play' }, { status: 502 });
      }
    }

    if (isVerified) {
      const paymentId = `pay_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
      
      // 1. 결제 내역 저장
      await getAdminDb().collection('payments').doc(paymentId).set({
        payment_id: paymentId,
        user_id: userId,
        purchase_token: purchaseToken,
        product_id: productId,
        amount: amount || 0,
        status: paymentStatus,
        created_at: new Date()
      });

      // 2. 유저 구독 상태 변경
      await getAdminDb().collection('Users').doc(userId).update({
        subscription_status: 'active'
      });

      return NextResponse.json({ success: true, message: 'Payment verified and status updated.' });
    } else {
      return NextResponse.json({ error: 'Payment verification failed' }, { status: 400 });
    }

  } catch (error: any) {
    console.error('Payment verification route error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
