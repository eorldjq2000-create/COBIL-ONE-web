import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";
import JSZip from 'jszip';
import { FieldValue } from 'firebase-admin/firestore';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import { z } from 'zod';

const CandidateSchema = z.object({
  name: z.coerce.string().default('이름 없음'),
  email: z.coerce.string().optional().catch(undefined),
  phone: z.coerce.string().optional().catch(undefined),
  appliedAt: z.any().optional(),
  stage: z.coerce.string().default('UNKNOWN'),
  talentPoolAgreed: z.coerce.boolean().default(false),
  rejectedAt: z.any().optional(),
  resumeUrl: z.coerce.string().optional().catch(undefined),
  photoUrl: z.coerce.string().optional().catch(undefined),
});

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
    const urlObj = new URL(urlOrKey);
    return urlObj.pathname.substring(1);
  }
  return urlOrKey;
}

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const token = authHeader.split("Bearer ")[1];
    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "";
    
    let decodedToken;
    try {
      decodedToken = await verifyFirebaseIdToken(token, projectId);
    } catch (e) {
      return NextResponse.json({ error: "Invalid token" }, { status: 401 });
    }
    const requestedByUid = decodedToken.uid;
    
    const userDoc = await adminDb.collection("Users").doc(requestedByUid).get();
    if (!userDoc.exists) return NextResponse.json({ error: "User not found" }, { status: 404 });
    const company_code = userDoc.data()?.company_code;
    if (!company_code) return NextResponse.json({ error: "No company associated" }, { status: 400 });

    const { applicantId } = await request.json();

    if (!applicantId || !company_code) {
      return NextResponse.json({ error: 'Missing required parameters' }, { status: 400 });
    }

    const candidateRef = adminDb.collection('Companies').doc(company_code).collection('Candidates').doc(applicantId);
    const candidateDoc = await candidateRef.get();
    
    if (!candidateDoc.exists) {
      return NextResponse.json({ error: 'Candidate not found' }, { status: 404 });
    }
    
    // Zod 기반 런타임 팩트체크 및 형변환 정제 (Sanitization)
    const parseResult = CandidateSchema.safeParse(candidateDoc.data());
    
    if (!parseResult.success) {
      return NextResponse.json({ 
        error: '데이터 무결성 검증 실패: 손상된 지원자 데이터입니다.', 
        details: parseResult.error.issues 
      }, { status: 422 });
    }
    
    const candidateData = parseResult.data;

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
        company_code,
        downloadedBy: requestedByUid,
        downloadedAt: FieldValue.serverTimestamp()
      });
    }

    return new Response(zipContent as BodyInit, {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${encodeURIComponent(candidateData.name)}_SAR.zip"`
      }
    });

  } catch (error: unknown) {
    const errorMsg = error instanceof Error ? error.message : 'Internal Server Error';
    console.error('Failed to generate SAR zip:', error);
    return NextResponse.json({ error: errorMsg }, { status: 500 });
  }
}
