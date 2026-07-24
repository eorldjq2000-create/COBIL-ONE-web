import { NextResponse } from 'next/server';
import { adminStorage } from '@/lib/firebase-admin';

export async function POST(request: Request) {
  try {
    const { fileName, contentType, companyCode, jobId, idempotencyKey } = await request.json();
    
    if (!companyCode || !jobId || !fileName) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const candidateId = idempotencyKey || ('cand_' + Date.now() + Math.random().toString(36).substring(2, 7));
    
    let bucketName = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || process.env.FIREBASE_STORAGE_BUCKET;
    if (bucketName && bucketName.includes('.firebasestorage.app')) {
      bucketName = bucketName.replace('.firebasestorage.app', '.appspot.com');
    }
    
    const bucket = adminStorage.bucket(bucketName);
    const path = `resumes/${companyCode}/${jobId}/${candidateId}_${fileName}`;
    const file = bucket.file(path);

    const [uploadUrl] = await file.getSignedUrl({
      version: 'v4',
      action: 'write',
      expires: Date.now() + 15 * 60 * 1000, // 15 minutes
      contentType,
    });
    
    const [readUrl] = await file.getSignedUrl({
      action: 'read',
      expires: '01-01-2099',
    });

    return NextResponse.json({ uploadUrl, readUrl, candidateId });
  } catch (err: any) {
    console.error('Failed to generate upload URL:', err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
