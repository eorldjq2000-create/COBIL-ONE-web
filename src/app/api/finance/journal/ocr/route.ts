import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { validateFileMagicNumber } from '@/utils/fileValidator';
import { acquireOcrLock, completeOcrLock, refundOcrLock } from '@/services/tokens/ocrTokenLock';
import { executeJournalOcr } from './journalOcrEngine';

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    // 1. 인증 검증 (상단 분리)
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }
    const company_code = auth.userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // 2. 헤더 및 입력값 검증
    const idempotencyKey = req.headers.get('Idempotency-Key');
    if (!idempotencyKey) {
      return NextResponse.json({ error: 'Idempotency-Key header is required' }, { status: 400 });
    }

    const formData = await req.formData();
    const file = formData.get('file') as File;
    const formCompanyCode = formData.get('companyCode') as string;

    if (!file || !formCompanyCode) {
      return NextResponse.json({ error: 'Missing file or companyCode' }, { status: 400 });
    }

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      return NextResponse.json({ error: 'Unsupported file type. Only JPEG, PNG, WEBP are allowed.' }, { status: 400 });
    }
    if (file.size > 5 * 1024 * 1024) {
      return NextResponse.json({ error: 'File size exceeds 5MB limit.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const apiKeyDoc = await adminDb.collection('system_config').doc('global_apis').get();
    if (!apiKeyDoc.exists) {
      return NextResponse.json({ error: 'OCR API keys not configured in Admin' }, { status: 500 });
    }
    const apiKeys = apiKeyDoc.data();
    const activeProvider = apiKeys?.active_ocr_provider || 'openai';

    const buffer = Buffer.from(await file.arrayBuffer());
    
    // [SECURITY PATCH] 1. Magic Number 검증
    if (!validateFileMagicNumber(buffer, file.type)) {
      return NextResponse.json({ error: '파일 위변조가 감지되었습니다. (Err-400)' }, { status: 400 });
    }

    // 3. 멱등성 락 및 AI 토큰 차감
    let lockAcquired = false;
    try {
      await acquireOcrLock(adminDb, {
        cc: company_code,
        idempotencyKey,
        uid: auth.uid,
        description: '영수증 OCR 분석',
        usageFeature: 'journal_ocr',
      });
      lockAcquired = true;
    } catch (caught: any) {
      if (caught.code === 6 || caught.message?.includes('ALREADY_EXISTS') || caught.message?.includes('Duplicate')) {
        return NextResponse.json({ error: '이미 진행 중인 작업입니다. 잠시 후 다시 확인해주세요.' }, { status: 409 });
      }
      if (caught.code === 'COMPANY_NOT_FOUND' || caught.message === 'Company not found') {
        return NextResponse.json({ error: 'Company not found' }, { status: 404 });
      }
      if (caught.code === 'INSUFFICIENT_TOKENS' || caught.message === 'Insufficient coins' || caught.message?.includes('Insufficient')) {
        return NextResponse.json({ error: 'Insufficient coins. 10 coins required.' }, { status: 402 });
      }
      throw caught;
    }

    // 4. AI OCR 실행 및 완료 처리
    try {
      const { ocrData, ocrRawText } = await executeJournalOcr({
        activeProvider,
        apiKeys,
        buffer,
        file,
      });

      await completeOcrLock(adminDb, company_code, idempotencyKey);

      return NextResponse.json({ success: true, ocrData, ocrRawText });
    } catch (aiError: any) {
      console.error('OCR AI Error:', aiError);
      
      if (lockAcquired) {
        try {
          await refundOcrLock(adminDb, company_code, idempotencyKey, {
            description: '문서 분석 시스템 오류 환불',
            keyStatus: 'FAILED',
          });
        } catch (refundError) {
          console.error('Failed to refund OCR coins:', refundError);
        }
      }

      return NextResponse.json({ error: '문서 분석에 실패하여 10코인이 안전하게 환불되었습니다.' }, { status: 500 });
    }
  } catch (error: any) {
    return apiError(error);
  }
}
