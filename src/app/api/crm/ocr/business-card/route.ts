import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyFirebaseIdToken } from '@/lib/verify-firebase-token';
import { validateFileMagicNumber } from '@/utils/fileValidator';
import { acquireCardLock, completeCardLock, refundCardLock } from './cardLockService';
import { extractBusinessCardData } from './cardOcrEngine';
import { checkRateLimit } from '@/lib/rateLimit';

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    // 1. 인증 검증 (상단 분리)
    const authHeader = req.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const token = authHeader.split('Bearer ')[1];
    const decoded = await verifyFirebaseIdToken(token, process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'cobilone');
    if (!decoded) {
      return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
    }

    const rateLimit = await checkRateLimit(`business_card_ocr_${decoded.uid}`, 20, 3600);
    if (!rateLimit.success) {
      return NextResponse.json(
        { error: '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.' },
        { status: 429 }
      );
    }

    // 2. 헤더 및 입력값 검증
    const idempotencyKey = req.headers.get('Idempotency-Key');
    if (!idempotencyKey) {
      return NextResponse.json({ error: 'Idempotency-Key header is required' }, { status: 400 });
    }

    const formData = await req.formData();
    const file = formData.get('file') as File;
    const company_code = formData.get('companyCode') as string;

    if (!file || !company_code) {
      return NextResponse.json({ error: 'Missing file or companyCode' }, { status: 400 });
    }

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      return NextResponse.json({ error: 'Unsupported file type' }, { status: 400 });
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

    // 3. Rate limiting & 멱등성 락 & AI 코인 차감
    let lockAcquired = false;
    let coinLogId = '';
    try {
      const lockResult = await acquireCardLock({
        adminDb,
        company_code: company_code,
        idempotencyKey,
        uid: decoded.uid
      });
      coinLogId = lockResult.coinLogId;
      lockAcquired = true;
    } catch (e: any) {
      if (e.message === 'RATE_LIMIT_EXCEEDED') {
        return NextResponse.json({ error: '요청이 너무 많습니다. 10초 후에 다시 시도해주세요. (DDoS 방어)' }, { status: 429 });
      }
      if (e.code === 6 || e.message?.includes('ALREADY_EXISTS') || e.message?.includes('Duplicate')) {
        return NextResponse.json({ error: '이미 진행 중인 작업입니다. 잠시 후 다시 확인해주세요.' }, { status: 409 });
      }
      if (e.message === 'Company not found') return NextResponse.json({ error: 'Company not found' }, { status: 404 });
      if (e.message === 'Insufficient coins') return NextResponse.json({ error: 'Insufficient coins. 10 coins required.' }, { status: 402 });
      throw e;
    }

    // 4. OCR 추출 및 완료 처리
    try {
      const ocrData = await extractBusinessCardData({
        activeProvider,
        apiKeys,
        buffer,
        file,
      });

      await completeCardLock(adminDb, idempotencyKey, coinLogId);

      return NextResponse.json({ success: true, data: ocrData });
    } catch (aiError: any) {
      console.error('Business Card OCR AI Error:', aiError);
      
      if (lockAcquired) {
        await refundCardLock(adminDb, company_code, idempotencyKey, coinLogId);
      }

      return NextResponse.json({ error: '문서 분석에 실패하여 10코인이 안전하게 환불되었습니다.' }, { status: 500 });
    }
  } catch (error: any) {
    console.error('Business Card OCR API Error:', error);
    return NextResponse.json({ error: '시스템 처리 중 오류가 발생했습니다. (Err-500)' }, { status: 500 });
  }
}
