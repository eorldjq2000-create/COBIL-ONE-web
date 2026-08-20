import { apiError } from '@/lib/apiErrorResponse';
import { NextResponse } from 'next/server';
import { adminMessaging, adminDb } from '@/lib/firebaseAdmin';

export async function POST(req: Request) {
  try {
    const { targetUid, title, body, data } = await req.json();

    if (!targetUid || !title || !body) {
      return NextResponse.json({ error: 'Missing required parameters' }, { status: 400 });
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
    
    const failedTokens: string[] = [];
    if (response.failureCount > 0) {
      const deletePromises: Promise<FirebaseFirestore.WriteResult>[] = [];
      response.responses.forEach((resp: import('firebase-admin/messaging').SendResponse, idx: number) => {
        if (!resp.success) {
          const failedToken = tokens[idx];
          if (failedToken) {
            failedTokens.push(failedToken);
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
      failedTokens
    });

  } catch (error: any) {
    return apiError(error);
  }
}
