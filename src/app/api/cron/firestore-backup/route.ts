import { apiError } from '@/lib/apiErrorResponse';
export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { GoogleAuth } from 'google-auth-library';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';

export async function POST(request: Request) {
  // Cron 비밀키 검증
  const authHeader = request.headers.get('authorization');
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const backupBucket = process.env.FIRESTORE_BACKUP_BUCKET;
  if (!backupBucket) {
    console.log('[CRON_FIRESTORE_BACKUP] FIRESTORE_BACKUP_BUCKET 환경변수가 설정되지 않아 백업을 스킵합니다.');
    return NextResponse.json({
      skipped: true,
      reason: 'FIRESTORE_BACKUP_BUCKET_NOT_CONFIGURED',
    });
  }

  const rawPrivateKey = process.env.FIREBASE_PRIVATE_KEY;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;

  if (!projectId || !clientEmail || !rawPrivateKey) {
    console.error('[CRON_FIRESTORE_BACKUP_ERROR] Firebase 자격 증명이 올바르지 않습니다.');
    return NextResponse.json({ error: 'Missing firebase credentials' }, { status: 500 });
  }

  let privateKey = rawPrivateKey;
  if (!rawPrivateKey.includes('BEGIN PRIVATE KEY') && rawPrivateKey.length > 20) {
    try {
      const decoded = Buffer.from(rawPrivateKey, 'base64').toString('utf8');
      if (decoded.includes('BEGIN PRIVATE KEY')) {
        privateKey = decoded;
      }
    } catch {
      // ignore fallback
    }
  }
  if (privateKey) {
    privateKey = privateKey.replace(/\\n/g, '\n').replace(/^"(.*)"$/, '$1');
  }

  try {
    const auth = new GoogleAuth({
      credentials: {
        client_email: clientEmail,
        private_key: privateKey,
        project_id: projectId,
      },
      scopes: ['https://www.googleapis.com/auth/datastore'],
    });

    const client = await auth.getClient();
    const tokenResponse = await client.getAccessToken();
    const accessToken = tokenResponse.token;

    if (!accessToken) {
      throw new Error('Access token acquisition failed');
    }

    const outputUriPrefix = backupBucket.startsWith('gs://')
      ? backupBucket
      : `gs://${backupBucket}`;

    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default):exportDocuments`;
    const response = await fetchWithTimeout(
      url,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          outputUriPrefix: outputUriPrefix,
        }),
      },
      30000
    );

    if (!response.ok) {
      const errorText = await response.text();
      console.error('[CRON_FIRESTORE_BACKUP_ERROR] Firestore REST export call failed:', errorText);
      return NextResponse.json(
        { error: 'Export failed', details: errorText },
        { status: response.status }
      );
    }

    const data = await response.json();
    return NextResponse.json({ success: true, operation: data });
  } catch (error: any) {
    return apiError(error);
  }
}
