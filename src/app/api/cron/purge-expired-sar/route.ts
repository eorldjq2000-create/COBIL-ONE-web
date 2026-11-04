import { withCronRun } from '@/lib/cron/withCronRun';
import { apiError } from '@/lib/apiErrorResponse';
import { NextResponse } from 'next/server';
import { isAuthorizedCron } from '@/lib/cronAuth';
import { adminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { S3Client, DeleteObjectCommand } from '@aws-sdk/client-s3';

const s3Client = new S3Client({
  region: 'auto',
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || '',
  },
});

async function handleGet(request: Request) {
  // CRON_SECRET 검증 (Vercel Cron)
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const candidatesSnapshot = await adminDb.collectionGroup('Candidates')
      .where('stage', '==', 'REJECTED')
      .get();

    const now = new Date();
    const msPerDay = 1000 * 60 * 60 * 24;
    
    let purgedCount = 0;
    
    const batch = adminDb.batch();
    const deletePromises = [];
    
    const bucketName = 'cobilone-assets';

    for (const doc of candidatesSnapshot.docs) {
      const data = doc.data();
      if (!data.rejectedAt) continue;
      
      const rejectedDate = data.rejectedAt.toDate();
      const diffDays = (now.getTime() - rejectedDate.getTime()) / msPerDay;
      
      const retentionDays = data.talentPoolAgreed ? 180 : 5;
      
      if (diffDays > retentionDays) {
        // R2 파일 원본 삭제
        if (data.resumeUrl) {
          try {
            // URL 파싱 방지: upload-url 에서 직접 R2 Key를 전달하도록 수정 예정
            // 만약 기존 URL이 public/코빌원/... 이라면 추출
            let objectKey = data.resumeUrl;
            if (objectKey.startsWith('http')) {
              const parts = objectKey.split('/');
              const publicIdx = parts.indexOf('public');
              if (publicIdx !== -1) {
                objectKey = parts.slice(publicIdx).join('/');
              }
            }
            deletePromises.push(
              s3Client.send(new DeleteObjectCommand({ Bucket: bucketName, Key: objectKey }))
            );
          } catch (e) {
            console.error('Failed to parse or delete R2 resume:', e);
          }
        }
        
        if (data.photoUrl) {
          try {
            let objectKey = data.photoUrl;
            if (objectKey.startsWith('http')) {
              const parts = objectKey.split('/');
              const publicIdx = parts.indexOf('public');
              if (publicIdx !== -1) {
                objectKey = parts.slice(publicIdx).join('/');
              }
            }
            deletePromises.push(
              s3Client.send(new DeleteObjectCommand({ Bucket: bucketName, Key: objectKey }))
            );
          } catch (e) {
            console.error('Failed to parse or delete R2 photo:', e);
          }
        }
        
        // Firestore DB PII 삭제 (영구 비식별화)
        batch.update(doc.ref, {
          name: FieldValue.delete(),
          email: FieldValue.delete(),
          phone: FieldValue.delete(),
          resumeUrl: FieldValue.delete(),
          photoUrl: FieldValue.delete(),
          customAnswers: FieldValue.delete(),
          _isPurged: true
        });
        
        purgedCount++;
      }
    }

    if (deletePromises.length > 0) {
      await Promise.allSettled(deletePromises);
    }
    
    if (purgedCount > 0) {
      await batch.commit();
    }
    
    return NextResponse.json({ success: true, purgedCount });
  } catch (error: any) {
    return apiError(error);
  }
}

export const GET = withCronRun('purge-expired-sar', handleGet);
