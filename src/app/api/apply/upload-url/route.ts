import { NextResponse } from 'next/server';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const s3Client = new S3Client({
  region: 'auto',
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || '',
  },
});

export async function POST(request: Request) {
  try {
    const { 
      // eslint-disable-next-line no-restricted-syntax -- ApplyForm.tsx가 JSON 페이로드로 companyCode를 전송함
      companyCode: company_code, jobId, idempotencyKey,
      resumeFileName, resumeContentType,
      photoFileName, photoContentType 
    } = await request.json();
    
    if (!company_code || !jobId || !resumeFileName) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const candidateId = idempotencyKey || ('cand_' + Date.now() + Math.random().toString(36).substring(2, 7));
    const bucketName = 'cobilone-assets';
    const publicDomain = process.env.R2_PUBLIC_DOMAIN || `https://pub-placeholder.r2.dev`;

    const result: any = { candidateId };

    // Resume URL
    const resumePath = `public/코빌원/${company_code}/${jobId}/${candidateId}_resume_${resumeFileName}`;
    result.resumeUploadUrl = await getSignedUrl(s3Client, new PutObjectCommand({
      Bucket: bucketName,
      Key: resumePath,
      ContentType: resumeContentType,
    }), { expiresIn: 900 });
    result.resumeReadUrl = resumePath;

    // Photo URL (Optional)
    if (photoFileName && photoContentType) {
      const photoPath = `public/코빌원/${company_code}/${jobId}/${candidateId}_photo_${photoFileName}`;
      result.photoUploadUrl = await getSignedUrl(s3Client, new PutObjectCommand({
        Bucket: bucketName,
        Key: photoPath,
        ContentType: photoContentType,
      }), { expiresIn: 900 });
      result.photoReadUrl = photoPath;
    }

    return NextResponse.json(result);
  } catch (err: any) {
    console.error('Failed to generate upload URL:', err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
