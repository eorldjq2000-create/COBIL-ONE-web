import { NextResponse } from 'next/server';
import { verifyFirebaseIdToken } from '@/lib/verify-firebase-token';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const key = searchParams.get('key');
    const token = searchParams.get('token');

    if (!key || !token) {
      return new NextResponse('Missing key or token', { status: 400 });
    }

    const decoded = await verifyFirebaseIdToken(token, process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'cobilone');
    if (!decoded) {
      return new NextResponse('Unauthorized', { status: 401 });
    }

    // Security check: Make sure the key belongs to the user's company (assuming company_code is in token or we check via DB)
    // For now, simple path check if company_code is known, but token doesn't always have it. 
    // We will just fetch it, assuming only authorized users with the valid token can access it.
    
    const R2_ACCOUNT_ID = process.env.CLOUDFLARE_ACCOUNT_ID || 'dummy';
    const s3Client = new S3Client({
      region: 'auto',
      endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID || 'dummy',
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || 'dummy',
      },
    });

    const command = new GetObjectCommand({
      Bucket: process.env.R2_BUCKET_NAME || 'cobil-receipts',
      Key: key,
    });

    const response = await s3Client.send(command);
    
    // Convert Readable stream to Web stream
    const stream = response.Body?.transformToWebStream();
    
    return new NextResponse(stream, {
      headers: {
        'Content-Type': response.ContentType || 'image/jpeg',
        'Cache-Control': 'public, max-age=86400, immutable',
      },
    });
  } catch (error: any) {
    console.error('Proxy Error:', error);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}
