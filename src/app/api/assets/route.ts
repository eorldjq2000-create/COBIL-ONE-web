import { NextResponse } from 'next/server';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const s3Client = new S3Client({
  region: 'auto',
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || '',
  },
});

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    let url = searchParams.get('url');
    
    if (!url) {
      return NextResponse.json({ error: 'Missing url parameter' }, { status: 400 });
    }

    let key = url;
    try {
      const parsedUrl = new URL(url);
      key = parsedUrl.pathname.substring(1); // remove leading slash
    } catch(e) {
      // url might just be the key itself
    }

    if (!key) {
      return NextResponse.json({ error: 'Invalid url parameter' }, { status: 400 });
    }

    // decodeURIComponent is needed because URL pathname usually gets encoded
    key = decodeURIComponent(key);

    const command = new GetObjectCommand({
      Bucket: 'cobilone-assets',
      Key: key,
    });

    const signedUrl = await getSignedUrl(s3Client, command, { expiresIn: 3600 });
    
    return NextResponse.redirect(signedUrl);
  } catch (err: any) {
    console.error('Failed to generate read URL:', err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
