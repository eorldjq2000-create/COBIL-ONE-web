import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import JSZip from 'jszip';
import { FieldValue } from 'firebase-admin/firestore';

export async function POST(request: Request) {
  try {
    const { applicantId, companyCode, requestedByUid } = await request.json();

    if (!applicantId || !companyCode) {
      return NextResponse.json({ error: 'Missing required parameters' }, { status: 400 });
    }

    // 1. 지원자 데이터 조회 (회사, 공고에 상관없이 collectionGroup으로 찾거나, 
    // 실제로는 applicantId를 도큐먼트 ID로 가짐. 
    // 여기서는 collectionGroup('Candidates') 쿼리 사용
    const snapshot = await adminDb.collectionGroup('Candidates')
      .where('__name__', '>=', `Companies/${companyCode}/`)
      .where('__name__', '<', `Companies/${companyCode}0`)
      .get();
      
    let candidateDoc: any = null;
    let candidateData: any = null;
    let candidateRef: any = null;

    // TODO: applicantId로 최적화 검색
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

    // 2. 파기 기한 검증 (rejectedAt 기준)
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

    // 3. 파일 다운로드 및 인메모리 ZIP 생성
    const zip = new JSZip();

    // 이력서 fetch
    if (candidateData.resumeUrl) {
      try {
        const resumeRes = await fetch(candidateData.resumeUrl);
        if (resumeRes.ok) {
          const resumeBuffer = await resumeRes.arrayBuffer();
          zip.file(`${candidateData.name}_이력서.pdf`, resumeBuffer);
        } else {
          zip.file(`${candidateData.name}_이력서_다운로드_실패.txt`, `URL: ${candidateData.resumeUrl}`);
        }
      } catch (err) {
        zip.file(`${candidateData.name}_이력서_다운로드_실패.txt`, `Error: ${err}`);
      }
    }

    // 증명사진 fetch
    if (candidateData.photoUrl) {
      try {
        const photoRes = await fetch(candidateData.photoUrl);
        if (photoRes.ok) {
          const photoBuffer = await photoRes.arrayBuffer();
          // photoUrl이 jpg인지 png인지 모르지만 기본적으로 jpg 확장자로
          zip.file(`${candidateData.name}_증명사진.jpg`, photoBuffer);
        } else {
          zip.file(`${candidateData.name}_증명사진_다운로드_실패.txt`, `URL: ${candidateData.photoUrl}`);
        }
      } catch (err) {
        zip.file(`${candidateData.name}_증명사진_다운로드_실패.txt`, `Error: ${err}`);
      }
    }
    
    // 지원자 정보 텍스트 추출
    const infoText = `지원자: ${candidateData.name}\n이메일: ${candidateData.email}\n연락처: ${candidateData.phone}\n지원일시: ${candidateData.appliedAt?.toDate?.()?.toLocaleString() || 'N/A'}`;
    zip.file(`${candidateData.name}_기본정보.txt`, infoText);

    const zipContent = await zip.generateAsync({ type: 'nodebuffer' });

    // 4. 감사 로그 (Audit Log) 저장
    if (requestedByUid) {
      await adminDb.collection('download_logs').add({
        applicantId,
        companyCode,
        downloadedBy: requestedByUid,
        downloadedAt: FieldValue.serverTimestamp()
      });
    }

    // 5. 응답 반환 (Stream/Buffer)
    return new Response(zipContent, {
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
