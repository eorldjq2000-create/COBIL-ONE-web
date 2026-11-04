export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { isAuthorizedCron } from '@/lib/cronAuth';
import { GoogleAuth } from 'google-auth-library';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { withCronRun } from '@/lib/cron/withCronRun';

async function logBackupResult(data: {
  status: 'SUCCESS' | 'FAIL';
  success: boolean;
  operationName: string | null;
  outputUriPrefix?: string | null;
  error?: string | null;
}) {
  try {
    const db = getAdminDb();
    const now = new Date();
    await db.collection('SystemLogs').add({
      type: 'backup',
      status: data.status,
      success: data.success,
      operationName: data.operationName,
      outputUriPrefix: data.outputUriPrefix || null,
      error: data.error || null,
      timestamp: now.toISOString(),
      created_at: now,
    });
  } catch (logErr) {
    console.error('[CRON_FIRESTORE_BACKUP_LOG_ERROR]', logErr);
  }
}

async function handlePost(request: Request) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const backupBucket = process.env.FIRESTORE_BACKUP_BUCKET;
  if (!backupBucket) {
    console.warn('[CRON_FIRESTORE_BACKUP] FIRESTORE_BACKUP_BUCKET 환경변수가 설정되지 않았습니다.');
    return NextResponse.json({ error: 'BACKUP_BUCKET_NOT_CONFIGURED' }, { status: 503 });
  }

  const rawPrivateKey = process.env.FIREBASE_PRIVATE_KEY;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;

  if (!projectId || !clientEmail || !rawPrivateKey) {
    console.error('[CRON_FIRESTORE_BACKUP_ERROR] Firebase 자격 증명이 올바르지 않습니다.');
    const errorMsg = 'Missing firebase credentials';
    await logBackupResult({ status: 'FAIL', success: false, operationName: null, error: errorMsg });
    return NextResponse.json({ error: errorMsg }, { status: 500 });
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

  const outputUriPrefix = backupBucket.startsWith('gs://') ? backupBucket : `gs://${backupBucket}`;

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

    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default):exportDocuments`;
    const response = await fetchWithTimeout(
      url,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ outputUriPrefix }),
      },
      30000
    );

    if (!response.ok) {
      const errorText = await response.text();
      console.error('[CRON_FIRESTORE_BACKUP_ERROR] Firestore REST export call failed:', errorText);
      let parsedDetails: any = null;
      try {
        parsedDetails = JSON.parse(errorText);
      } catch {
        parsedDetails = errorText;
      }
      const message = parsedDetails?.error?.message || errorText || 'Google API export failed';
      await logBackupResult({
        status: 'FAIL',
        success: false,
        operationName: null,
        outputUriPrefix,
        error: message,
      });
      return NextResponse.json(
        { error: 'Export failed', status: response.status, message, details: parsedDetails },
        { status: response.status }
      );
    }

    const data = await response.json();
    const operationName = data?.name || data?.operationName || 'unknown';

    await logBackupResult({ status: 'SUCCESS', success: true, operationName, outputUriPrefix });

    return NextResponse.json({
      ok: true,
      operationName,
      outputUriPrefix,
      bucket_path: outputUriPrefix,
      collections: 'ALL',
      bytes: data?.metadata?.progressBytes?.completedWork || 0,
      meta: {
        bytes: data?.metadata?.progressBytes?.completedWork || 0,
        collections: 'ALL',
        bucket_path: outputUriPrefix,
      },
    });
  } catch (error: any) {
    const errorMsg = error?.message || 'Internal server error during backup';
    console.error('[CRON_FIRESTORE_BACKUP_EXCEPTION]', error);
    await logBackupResult({
      status: 'FAIL',
      success: false,
      operationName: null,
      outputUriPrefix,
      error: errorMsg,
    });
    return apiError(error, '백업 처리 중 서버 오류가 발생했습니다.', 500);
  }
}

export const POST = withCronRun('firestore-backup', handlePost);
export const GET = withCronRun('firestore-backup', handlePost);
