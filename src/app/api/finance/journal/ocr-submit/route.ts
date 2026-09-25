import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { r2Client } from '@/lib/r2';
import { v4 as uuidv4 } from 'uuid';
import { FieldValue } from 'firebase-admin/firestore';
import { addAiUsageLog } from '@/lib/ai/aiUsageLog';

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const verifiedUid = authResult.uid;
    const verifiedUserData = authResult.userData;
    const user_company_code = verifiedUserData.company_code;

    const idempotencyKey = req.headers.get('Idempotency-Key');

    interface OcrJournalData {
      date?: string; entry_date?: string; total_amount?: number; amount?: number; tax_amount?: number;
      client_name?: string; vendor_name?: string; voucher_type?: string; account_title?: string;
      description?: string; raw_ocr_text?: string; status?: string; [key: string]: unknown;
    }

    let company_code_str = '';
    let journalData: OcrJournalData = {};
    let file: File | null = null;

    const contentType = req.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const jsonBody = await req.json();
      company_code_str = jsonBody.company_code || jsonBody.company_code_str;
      const dateVal = jsonBody.date || jsonBody.issueDate || new Date().toISOString().slice(0, 10);
      const amountVal = Number(jsonBody.totalAmount || 0);
      const vendorVal = jsonBody.vendorName || '미상호';
      journalData = {
        date: dateVal,
        entry_date: dateVal,
        total_amount: amountVal,
        amount: amountVal,
        tax_amount: Math.round(amountVal * 0.1),
        client_name: vendorVal,
        vendor_name: vendorVal,
        voucher_type: '매입전표',
        account_title: '복리후생비',
        description: `[AI OCR 스캔] ${vendorVal}`,
        raw_ocr_text: jsonBody.rawText || jsonBody.ocrRawText || '',
        status: 'PENDING',
      };
    } else {
      const formData = await req.formData();
      file = formData.get('file') as File | null;
      company_code_str = (formData.get('company_code') || formData.get('cc')) as string;
      const journalDataStr = formData.get('journalData') as string;
      if (journalDataStr) {
        journalData = JSON.parse(journalDataStr);
      }
    }

    if (!company_code_str) {
      company_code_str = user_company_code;
    }

    if (user_company_code !== company_code_str) {
      return NextResponse.json({ error: '🚨 [보안 거부] 타사 회계 전표 작성 권한이 없습니다.' }, { status: 403 });
    }

    const adminDb = getAdminDb();
    const companyRef = adminDb.collection('Companies').doc(company_code_str);
    const journalId = uuidv4();
    let objectKey = '';

    if (idempotencyKey) {
      const idempotencyRef = adminDb.collection('IdempotencyKeys').doc(idempotencyKey);
      const idempotencyDoc = await idempotencyRef.get();
      if (idempotencyDoc.exists) {
        return NextResponse.json({ error: 'Duplicate request detected' }, { status: 409 });
      }
    }

    // Upload to R2 if file exists
    if (file) {
      // 파일이 존재하면(원본 보관 옵션 B 선택 시) 100코인이 요구됨
      const companyDoc = await companyRef.get();
      if (!companyDoc.exists) {
        return NextResponse.json({ error: 'Company not found' }, { status: 404 });
      }
      const companyCoins = companyDoc.data()?.ai_token_balance ?? 0;
      if (companyCoins < 100) {
        return NextResponse.json({ error: '영수증 원본 보관을 위한 잔여 코인(100코인)이 부족합니다.' }, { status: 402 });
      }
      const buffer = Buffer.from(await file.arrayBuffer());
      const now = new Date();
      const yyyy = now.getFullYear();
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      objectKey = `${company_code_str}/receipts/${yyyy}/${mm}/${journalId}.jpg`;

      let s3Retries = 3;
      while (s3Retries > 0) {
        try {
          await r2Client.send(new PutObjectCommand({
            Bucket: process.env.R2_BUCKET_NAME || 'cobil-receipts',
            Key: objectKey,
            Body: buffer,
            ContentLength: buffer.length,
            ContentType: file.type || 'image/jpeg'
          }));
          break;
        } catch (uploadError: any) {
          s3Retries--;
          if (s3Retries === 0) throw new Error(`R2 Upload failed after retries: ${uploadError.message}`);
          await new Promise(r => setTimeout(r, 1000));
        }
      }
      
      // 스토리지 업로드 성공 시 100코인 트랜잭션 차감 및 멱등성 락 설정
      await adminDb.runTransaction(async (t) => {
        const currentCompanyDoc = await t.get(companyRef);
        const currentCoins = currentCompanyDoc.data()?.ai_token_balance ?? 0;
        if (currentCoins < 100) throw new Error('Insufficient coins during transaction');

        if (idempotencyKey) {
          const idempotencyRef = adminDb.collection('IdempotencyKeys').doc(idempotencyKey);
          const currentIdem = await t.get(idempotencyRef);
          if (currentIdem.exists) throw new Error('Duplicate request detected during transaction');

          const expireAt = new Date();
          expireAt.setDate(expireAt.getDate() + 1);
          t.set(idempotencyRef, {
            created_at: FieldValue.serverTimestamp(),
            expireAt: expireAt,
            company_code: company_code_str
          });
        }

        t.update(companyRef, { ai_token_balance: FieldValue.increment(-100) });

        const coinLogRef = adminDb.collection('CoinTransactions').doc();
        t.set(coinLogRef, {
          // eslint-disable-next-line no-restricted-syntax -- CoinTransactions 문서의 기존 스키마 키(AiCoinHistorySection.tsx가 읽음), 변경 시 별도 데이터 마이그레이션 필요
          companyCode: company_code_str,
          amount: -100,
          type: 'RECEIPT_OCR_STORAGE',
          status: 'COMPLETED',
          description: `영수증 전표 OCR 및 원본 스토리지 적재`,
          uid: verifiedUid,
          refId: journalId,
          refType: 'JOURNAL_ENTRY',
          created_at: FieldValue.serverTimestamp(),
        });

        addAiUsageLog(t, companyRef, {
          feature: 'journal_ocr',
          tokens: 100,
          uid: verifiedUid,
          meta: { journalId },
        });
      });
    }

    // Save to Firestore
    const newEntryRef = companyRef.collection('JournalEntries').doc(journalId);
    
    // Check user data for creator_name
    const userDoc = await adminDb.collection('Users').doc(verifiedUid).get();
    const userData = userDoc.data() || {};

    await newEntryRef.set({
      id: journalId,
      ...journalData,
      r2_object_key: objectKey || null,
      created_at: FieldValue.serverTimestamp(),
      created_by: verifiedUid,
      creator_name: userData.name || userData.user_name || '관리자'
    });

    return NextResponse.json({ success: true, id: journalId });
  } catch (error: any) {
    console.error('OCR Submit Error:', error);
    if (error.message === 'Insufficient coins during transaction') {
       return NextResponse.json({ error: '영수증 원본 보관을 위한 잔여 코인(100코인)이 부족합니다.' }, { status: 402 });
    }
    if (error.message === 'Duplicate request detected during transaction') {
       return NextResponse.json({ error: 'Duplicate request detected' }, { status: 409 });
    }
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
