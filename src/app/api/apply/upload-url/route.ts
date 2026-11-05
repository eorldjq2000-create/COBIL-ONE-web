import { apiError } from '@/lib/apiErrorResponse';
import { NextResponse } from 'next/server';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import path from 'path';
import { checkRateLimit } from '@/lib/rateLimit';
import { getAdminDb } from '@/lib/firebase-admin';
import { getApplySecret, signResumeToken } from '../applyToken';

const MAX_RESUME_SIZE = 20 * 1024 * 1024;
const MAX_PHOTO_SIZE = 10 * 1024 * 1024;

const ALLOWED_RESUME = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);
const ALLOWED_PHOTO = new Set(['image/jpeg', 'image/png', 'image/webp']);

function safeFileName(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length === 0) return null;
  const base = path.basename(raw.replace(/\\/g, '/'));   // 경로 제거 (윈도 구분자 포함)
  const cleaned = base
    .replace(/[^A-Za-z0-9._-]/g, '_') // 허용 문자만
    .replace(/\.\.+/g, '_');          // .. 경로 조작 기호 제거
  if (!cleaned || cleaned === '.' || cleaned === '..') return null;
  return cleaned.slice(0, 120);                          // 길이 상한
}

function safeSegment(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length === 0) return null;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(raw)) return null;
  return raw;
}

function isValidPositiveInt(val: unknown, max: number): val is number {
  return typeof val === 'number' && Number.isInteger(val) && val > 0 && val <= max;
}

const s3Client = new S3Client({
  region: 'auto',
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || '',
  },
  requestChecksumCalculation: 'WHEN_REQUIRED',
});

export async function POST(request: Request) {
  try {
    const { 
      // eslint-disable-next-line no-restricted-syntax -- ApplyForm.tsx가 JSON 페이로드로 companyCode를 전송함
      companyCode: company_code, jobId, idempotencyKey,
      resumeFileName, resumeContentType, resumeFileSize, resumeSize,
      photoFileName, photoContentType, photoFileSize, photoSize,
    } = await request.json();
    
    if (!company_code || !jobId || !resumeFileName) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    if (!safeSegment(company_code) || !safeSegment(jobId)) {
      return NextResponse.json({ error: 'Invalid company code or job ID format' }, { status: 400 });
    }

    if (idempotencyKey !== undefined && idempotencyKey !== null) {
      if (!safeSegment(idempotencyKey)) {
        return NextResponse.json({ error: 'Invalid idempotencyKey format' }, { status: 400 });
      }
    }

    const safeResume = safeFileName(resumeFileName);
    if (!safeResume) {
      return NextResponse.json({ error: 'Invalid resume file name' }, { status: 400 });
    }

    const finalResumeSize = resumeFileSize ?? resumeSize;
    if (!isValidPositiveInt(finalResumeSize, MAX_RESUME_SIZE)) {
      return NextResponse.json({
        error: `Invalid resume file size. Must be an integer between 1 and ${MAX_RESUME_SIZE}`
      }, { status: 400 });
    }

    let safePhoto: string | null = null;
    let finalPhotoSize: number | undefined;
    if (photoFileName || photoContentType || photoFileSize !== undefined || photoSize !== undefined) {
      if (!photoFileName || !photoContentType || !ALLOWED_PHOTO.has(photoContentType)) {
        return NextResponse.json({
          error: 'Invalid photoContentType. Allowed types: image/jpeg, image/png, image/webp'
        }, { status: 400 });
      }
      safePhoto = safeFileName(photoFileName);
      if (!safePhoto) {
        return NextResponse.json({ error: 'Invalid photo file name' }, { status: 400 });
      }
      finalPhotoSize = photoFileSize ?? photoSize;
      if (!isValidPositiveInt(finalPhotoSize, MAX_PHOTO_SIZE)) {
        return NextResponse.json({
          error: `Invalid photo file size. Must be an integer between 1 and ${MAX_PHOTO_SIZE}`
        }, { status: 400 });
      }
    }

    if (!resumeContentType || !ALLOWED_RESUME.has(resumeContentType)) {
      return NextResponse.json({
        error: 'Invalid resumeContentType. Allowed types: application/pdf, application/msword, application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      }, { status: 400 });
    }

    const secret = getApplySecret();
    if (!secret) {
      return NextResponse.json({ error: 'Server secret is not configured' }, { status: 500 });
    }

    const rateLimit = await checkRateLimit(`apply_upload_${company_code}_${jobId}`, 30, 3600);
    if (!rateLimit.success) {
      return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
    }

    const rawIp =
      request.headers?.get?.('x-forwarded-for')?.split(',')[0]?.trim() ||
      request.headers?.get?.('x-real-ip')?.trim() ||
      '';
    if (rawIp) {
      const ipRateLimit = await checkRateLimit(`apply_upload_ip_${rawIp}`, 30, 3600);
      if (!ipRateLimit.success) {
        return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
      }
    }

    const db = getAdminDb?.();
    if (db?.collection) {
      const jobDoc = await db
        .collection('Companies')
        .doc(company_code)
        .collection('JobPostings')
        .doc(jobId)
        .get();
      if (!jobDoc.exists) {
        return NextResponse.json({ error: 'JOB_NOT_FOUND' }, { status: 404 });
      }
      const jobStatus = jobDoc.data()?.status;
      if (jobStatus === 'CLOSED') {
        return NextResponse.json({ error: 'JOB_CLOSED' }, { status: 403 });
      }
    }

    if (!process.env.R2_PUBLIC_DOMAIN) {
      return NextResponse.json({ error: 'R2_PUBLIC_DOMAIN is not configured' }, { status: 503 });
    }

    const candidateId = idempotencyKey || ('cand_' + Date.now() + Math.random().toString(36).substring(2, 7));
    const bucketName = 'cobilone-assets';

    const result: any = { candidateId };

    // Resume URL
    const resumePath = `public/코빌원/${company_code}/${jobId}/${candidateId}_resume_${safeResume}`;
    result.resumeUploadUrl = await getSignedUrl(s3Client, new PutObjectCommand({
      Bucket: bucketName,
      Key: resumePath,
      ContentType: resumeContentType,
      ContentLength: finalResumeSize,
    }), { expiresIn: 900 });
    result.resumeReadUrl = resumePath;

    // Photo URL (Optional)
    let photoPath: string | undefined;
    if (safePhoto && photoContentType && finalPhotoSize !== undefined) {
      photoPath = `public/코빌원/${company_code}/${jobId}/${candidateId}_photo_${safePhoto}`;
      result.photoUploadUrl = await getSignedUrl(s3Client, new PutObjectCommand({
        Bucket: bucketName,
        Key: photoPath,
        ContentType: photoContentType,
        ContentLength: finalPhotoSize,
      }), { expiresIn: 900 });
      result.photoReadUrl = photoPath;
    }

    // Issue HMAC resumeToken for apply verification
    const exp = Date.now() + 3600 * 1000;
    result.resumeToken = signResumeToken({
      company_code,
      jobId,
      candidateId,
      resumeUrl: resumePath,
      photoUrl: photoPath,
      exp,
    }, secret);

    return NextResponse.json(result);
  } catch (err: any) {
    return apiError(err);
  }
}
