import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const key = searchParams.get('key');
    const token = searchParams.get('token');

    if (!key || !token) {
      return new NextResponse('Missing key or token', { status: 400 });
    }

    const authReq = (!req.headers.get('authorization') && token)
      ? new NextRequest(req.url, { headers: { authorization: `Bearer ${token}` } })
      : req;
    const auth = await verifyUser(authReq);
    if (auth.error || !auth.uid || !auth.userData) {
      return new NextResponse(auth.error || 'Unauthorized', { status: auth.status || 401 });
    }

    // Security check: Make sure the key belongs to the user's company
    const company_code = auth.userData.company_code;

    if (!company_code || !key.startsWith(`${company_code}/`)) {
      return new NextResponse('Forbidden: Access to another company receipt is denied', { status: 403 });
    }
    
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
