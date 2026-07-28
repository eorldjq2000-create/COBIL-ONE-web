import { NextResponse } from 'next/server';
import { adminMessaging, adminDb } from '@/lib/firebaseAdmin';

// Default is Node.js serverless runtime for App Router, no edge export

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
    tokensSnapshot.forEach(doc => {
      const t = doc.data().token;
      if (t) tokens.push(t);
    });

    const message = {
      notification: { title, body },
      data: data || {},
      tokens
    };

    // Use the latest standard method sendEachForMulticast
    const response = await adminMessaging.sendEachForMulticast(message);
    
    const failedTokens: string[] = [];
    if (response.failureCount > 0) {
      const deletePromises: Promise<any>[] = [];
      response.responses.forEach((resp, idx) => {
        if (!resp.success) {
          failedTokens.push(tokens[idx]);
          const errCode = resp.error?.code;
          if (errCode === 'messaging/invalid-registration-token' || errCode === 'messaging/registration-token-not-registered') {
            const zombieToken = tokens[idx];
            deletePromises.push(
              adminDb.collection('Users').doc(targetUid).collection('fcmTokens').doc(zombieToken).delete()
            );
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
    console.error('Error sending push notification:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
