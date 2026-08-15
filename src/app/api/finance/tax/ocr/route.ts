import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyFirebaseIdToken } from '@/lib/verify-firebase-token';
import { validateFileMagicNumber } from '@/utils/fileValidator';
import { sanitizeOcrData, TaxInvoiceSchema } from '@/utils/ocrSchemas';
import { extractTaxInvoiceWithAi } from './ocrProviders';
import { lockOcrTransaction, completeOcrTransaction, refundOcrTransaction } from './ocrTransactions';

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const token = authHeader.split('Bearer ')[1];
    const decoded = await verifyFirebaseIdToken(token, process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'cobilone');
    if (!decoded) {
      return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
    }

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
    const idempotencyRef = adminDb.collection('IdempotencyKeys').doc(idempotencyKey);
    const companyRef = adminDb.collection('Companies').doc(company_code);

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

    let lockAcquired = false;
    let coinLogId = '';
    try {
      const lockResult = await lockOcrTransaction({
        adminDb,
        idempotencyRef,
        companyRef,
        company_code,
        idempotencyKey,
      });
      coinLogId = lockResult.coinLogId;
      lockAcquired = true;
    } catch (e: any) {
      if (e.code === 6 || e.message?.includes('ALREADY_EXISTS') || e.message?.includes('Duplicate')) {
        return NextResponse.json({ error: '이미 진행 중인 작업입니다. 잠시 후 다시 확인해주세요.' }, { status: 409 });
      }
      if (e.message === 'Company not found') return NextResponse.json({ error: 'Company not found' }, { status: 404 });
      if (e.message === 'Insufficient coins') return NextResponse.json({ error: 'Insufficient coins. 10 coins required.' }, { status: 402 });
      throw e;
    }

    const base64Image = buffer.toString('base64');

    try {
      let ocrData = await extractTaxInvoiceWithAi({
        activeProvider,
        apiKeys,
        file,
        buffer,
        base64Image,
      });

      if (!ocrData) {
        return NextResponse.json({ error: 'OCR failed to extract data' }, { status: 400 });
      }

      // [SECURITY PATCH] 2. Zod 데이터 정제 및 검증
      ocrData = sanitizeOcrData(TaxInvoiceSchema, ocrData);

      await completeOcrTransaction({
        adminDb,
        idempotencyRef,
        coinLogId,
      });

      return NextResponse.json({ success: true, data: ocrData });
    } catch (aiError: any) {
      console.error('Tax Invoice OCR AI Error:', aiError);

      if (lockAcquired) {
        await refundOcrTransaction({
          adminDb,
          idempotencyRef,
          companyRef,
          coinLogId,
          company_code,
          idempotencyKey,
        });
      }

      return NextResponse.json({ error: '문서 분석에 실패하여 10코인이 안전하게 환불되었습니다.' }, { status: 500 });
    }
  } catch (error: any) {
    console.error('Tax Invoice OCR API Error:', error);
    return NextResponse.json({ error: '시스템 처리 중 오류가 발생했습니다. (Err-500)' }, { status: 500 });
  }
}
