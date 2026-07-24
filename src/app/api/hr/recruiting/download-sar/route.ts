import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import JSZip from 'jszip';
import { FieldValue } from 'firebase-admin/firestore';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';

const s3Client = new S3Client({
  region: 'auto',
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || '',
  },
});

async function streamToBuffer(stream: any): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: any[] = [];
    stream.on('data', (chunk: any) => chunks.push(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

function parseObjectKey(urlOrKey: string): string {
  if (!urlOrKey) return '';
  if (urlOrKey.startsWith('http')) {
    const parts = urlOrKey.split('/');
    const publicIdx = parts.indexOf('public');
    if (publicIdx !== -1) {
      return parts.slice(publicIdx).join('/');
    }
    // Fallback: take the path after domain
    const urlObj = new URL(urlOrKey);
    return urlObj.pathname.substring(1);
  }
  return urlOrKey;
}

export async function POST(request: Request) {
  try {
    const { applicantId, companyCode, requestedByUid } = await request.json();

    if (!applicantId || !companyCode) {
      return NextResponse.json({ error: 'Missing required parameters' }, { status: 400 });
    }

    const snapshot = await adminDb.collectionGroup('Candidates')
      .where('__name__', '>=', `Companies/${companyCode}/`)
      .where('__name__', '<', `Companies/${companyCode}0`)
      .get();
      
    let candidateDoc: any = null;
    let candidateData: any = null;
    let candidateRef: any = null;

    for (const doc of snapshot.docs) {
      if (doc.id === applicantId) {
        candidateDoc = doc;
        candidateData = doc.data();
        candidateRef = doc.ref;
        break;
      }
    }

    if (!candidateData) {
      return NextResponse.json({ error: 'Candidate not found' }, { status: 404 });
    }

    if (candidateData.stage === 'REJECTED' && candidateData.rejectedAt) {
      const rejectedAtDate = candidateData.rejectedAt.toDate();
      const now = new Date();
      const daysSinceRejected = (now.getTime() - rejectedAtDate.getTime()) / (1000 * 60 * 60 * 24);
      
      const maxRetentionDays = candidateData.talentPoolAgreed ? 180 : 5;

      if (daysSinceRejected > maxRetentionDays) {
        return NextResponse.json(
          { error: `보관 기한이 만료되어 법적으로 파기된 데이터입니다.` }, 
          { status: 403 }
        );
      }
    }

    const zip = new JSZip();
    const bucketName = 'cobilone-assets';

    if (candidateData.resumeUrl) {
      try {
        const objectKey = parseObjectKey(candidateData.resumeUrl);
        const command = new GetObjectCommand({ Bucket: bucketName, Key: objectKey });
        const { Body } = await s3Client.send(command);
        if (Body) {
          const buffer = await streamToBuffer(Body);
          zip.file(`${candidateData.name}_이력서.pdf`, buffer);
        }
      } catch (err) {
        zip.file(`${candidateData.name}_이력서_다운로드_실패.txt`, `Error: ${err}`);
      }
    }

    if (candidateData.photoUrl) {
      try {
        const objectKey = parseObjectKey(candidateData.photoUrl);
        const command = new GetObjectCommand({ Bucket: bucketName, Key: objectKey });
        const { Body } = await s3Client.send(command);
        if (Body) {
          const buffer = await streamToBuffer(Body);
          zip.file(`${candidateData.name}_증명사진.jpg`, buffer);
        }
      } catch (err) {
        zip.file(`${candidateData.name}_증명사진_다운로드_실패.txt`, `Error: ${err}`);
      }
    }
    
    const infoText = `지원자: ${candidateData.name}\n이메일: ${candidateData.email}\n연락처: ${candidateData.phone}\n지원일시: ${candidateData.appliedAt?.toDate?.()?.toLocaleString() || 'N/A'}`;
    zip.file(`${candidateData.name}_기본정보.txt`, infoText);

    const zipContent = await zip.generateAsync({ type: 'nodebuffer' });

    if (requestedByUid) {
      await adminDb.collection('download_logs').add({
        applicantId,
        companyCode,
        downloadedBy: requestedByUid,
        downloadedAt: FieldValue.serverTimestamp()
      });
    }

    return new Response(zipContent as any, {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${encodeURIComponent(candidateData.name)}_SAR.zip"`
      }
    });

  } catch (error: any) {
    console.error('Failed to generate SAR zip:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
