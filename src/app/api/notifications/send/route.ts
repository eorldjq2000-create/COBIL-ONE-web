import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { adminMessaging, adminDb } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { checkRateLimit } from '@/lib/rateLimit';

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || "Unauthorized" }, { status: authResult.status || 401 });
    }

    // 권한 검사: master / admin 전용
    const callerRole = authResult.userData.role;
    if (callerRole !== 'master' && callerRole !== 'admin') {
      return NextResponse.json({ error: 'Forbidden', code: 'FORBIDDEN' }, { status: 403 });
    }

    // Rate Limit: 요청자별 30회/시간 (초과 시 429 + 발송 0회)
    const rateLimitResult = await checkRateLimit(`notifications:send:${authResult.uid}`, 30, 3600);
    if (!rateLimitResult.success) {
      return NextResponse.json(
        { error: "Too Many Requests: 알림 발송 한도를 초과했습니다 (시간당 30회)" },
        { status: 429 }
      );
    }

    const { targetUid, title, body, data } = await req.json();

    if (!targetUid || !title || !body) {
      return NextResponse.json({ error: 'Missing required parameters' }, { status: 400 });
    }

    const targetSnap = await adminDb.collection('Users').doc(targetUid).get();
    if (!targetSnap.exists) {
      return NextResponse.json({ error: '대상 사용자를 찾을 수 없습니다.' }, { status: 404 });
    }
    if (!authResult.userData.company_code || targetSnap.data()?.company_code !== authResult.userData.company_code) {
      return NextResponse.json({ error: '이 사용자에게 알림을 보낼 권한이 없습니다.' }, { status: 403 });
    }

    // Fetch FCM tokens for the user
    const tokensSnapshot = await adminDb.collection('Users').doc(targetUid).collection('fcmTokens').get();
    
    if (tokensSnapshot.empty) {
      return NextResponse.json({ message: 'No registered devices found for user' }, { status: 200 });
    }

    const tokens: string[] = [];
    tokensSnapshot.forEach((doc: FirebaseFirestore.QueryDocumentSnapshot) => {
      const t = doc.data()?.token;
      if (typeof t === 'string' && t.length > 0) tokens.push(t);
    });

    if (tokens.length === 0) {
      return NextResponse.json({ message: 'No valid FCM tokens found' }, { status: 200 });
    }

    const message = {
      notification: { title, body },
      data: data || {},
      tokens
    };

    const response = await adminMessaging.sendEachForMulticast(message);
    
    if (response.failureCount > 0) {
      const deletePromises: Promise<FirebaseFirestore.WriteResult>[] = [];
      response.responses.forEach((resp: import('firebase-admin/messaging').SendResponse, idx: number) => {
        if (!resp.success) {
          const failedToken = tokens[idx];
          if (failedToken) {
            const errCode = resp.error?.code;
            if (errCode === 'messaging/invalid-registration-token' || errCode === 'messaging/registration-token-not-registered') {
              deletePromises.push(
                adminDb.collection('Users').doc(targetUid).collection('fcmTokens').doc(failedToken).delete()
              );
            }
          }
        }
      });
      if (deletePromises.length > 0) {
        await Promise.all(deletePromises).catch(err => {
          console.error("Failed to delete some zombie tokens:", err);
        });
      }
    }

    return NextResponse.json({ 
      success: true, 
      successCount: response.successCount,
      failureCount: response.failureCount,
      failedTokenCount: response.failureCount,
    });

  } catch (error: any) {
    return apiError(error);
  }
}
