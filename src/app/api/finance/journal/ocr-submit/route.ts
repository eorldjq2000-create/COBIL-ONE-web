import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { r2Client } from '@/lib/r2';
import { v4 as uuidv4 } from 'uuid';
import { FieldValue } from 'firebase-admin/firestore';
import { readTokenState, writeConsume } from '@/services/tokens/tokenLedger';
import { getBalanceForPrecheck } from '@/services/tokens/tokenPrecheck';
import { toKstDateString } from '@/lib/kst';
import { findAccount } from '@/lib/finance/accountChart';
import { JournalEntrySchema, assertBalanced } from '@/validators/journalEntry.schema';
import { checkWritePermission } from '@/utils/permissions';
import { getPostingMode, resolveEntryStatus } from '@/lib/finance/postingMode';
import { assertMonthOpen, AccountingMonthLockedError } from '@/lib/finance/monthLock';

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const verifiedUid = authResult.uid;
    const user_company_code = authResult.userData.company_code;
    const idempotencyKey = req.headers.get('Idempotency-Key');

    const adminDb = getAdminDb();
    const canWrite = await checkWritePermission(verifiedUid, user_company_code, 'canWriteFinance', adminDb);
    if (!canWrite) {
      return NextResponse.json({ error: '재무/회계 쓰기 권한이 없습니다. (권한: canWriteFinance)' }, { status: 403 });
    }

    const postingMode = await getPostingMode(adminDb, user_company_code);

    let company_code_str = '';
    let journalData: any = {};
    let file: File | null = null;

    const contentType = req.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const jsonBody = await req.json();
      company_code_str = jsonBody.company_code || jsonBody.company_code_str;
      const rawAmount = jsonBody.totalAmount;
      const amountVal = Number(rawAmount);
      if (rawAmount === undefined || rawAmount === null || !Number.isInteger(amountVal) || amountVal <= 0) {
        return NextResponse.json({ error: '금액은 0보다 큰 정수여야 합니다.' }, { status: 400 });
      }

      const acc = jsonBody.account_code ? findAccount(jsonBody.account_code) : null;
      const debitCode = acc && acc.category === '비용' && acc.code.startsWith('8') ? acc.code : '811';
      const debitAccount = findAccount(debitCode) || { code: '811', name: '복리후생비' };
      const payableAccount = findAccount('253') || { code: '253', name: '미지급금' };
      const vendorVal = jsonBody.vendorName || jsonBody.client_name || '미상호';
      const rawDate = jsonBody.date || jsonBody.issueDate;
      const dateVal = typeof rawDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : toKstDateString();
      const rawText = jsonBody.rawText || jsonBody.ocrRawText || jsonBody.raw_ocr_text || '';

      const draftEntry = {
        type: 'MANUAL' as const,
        date: dateVal,
        total_amount: amountVal,
        description: `[AI OCR 스캔] ${vendorVal}`,
        status: resolveEntryStatus(postingMode, 'AUTO'),
        source: 'OCR',
        client_name: vendorVal,
        vendor_name: vendorVal,
        raw_ocr_text: rawText,
        lines: [
          { account_code: debitAccount.code, account_name: debitAccount.name, debit: amountVal, credit: 0, memo: `[AI OCR 스캔] ${vendorVal}` },
          { account_code: payableAccount.code, account_name: payableAccount.name, debit: 0, credit: amountVal, memo: `[AI OCR 스캔] ${vendorVal}` },
        ],
      };
      try {
        journalData = JournalEntrySchema.parse(draftEntry);
        assertBalanced(journalData);
      } catch {
        return NextResponse.json({ error: '전표 형식이 올바르지 않거나 차변/대변 합계가 일치하지 않습니다.' }, { status: 400 });
      }
    } else {
      const formData = await req.formData();
      file = formData.get('file') as File | null;
      company_code_str = (formData.get('company_code') || formData.get('cc')) as string;
      const journalDataStr = formData.get('journalData') as string;
      if (!journalDataStr) return NextResponse.json({ error: 'journalData가 누락되었습니다.' }, { status: 400 });
      let rawData: any;
      try {
        rawData = JSON.parse(journalDataStr);
      } catch {
        return NextResponse.json({ error: '잘못된 JSON 형식의 journalData입니다.' }, { status: 400 });
      }
      rawData.status = resolveEntryStatus(postingMode, 'MANUAL');
      if (!rawData.type) rawData.type = 'MANUAL';
      if (!rawData.source) rawData.source = 'OCR';
      try {
        journalData = JournalEntrySchema.parse(rawData);
        assertBalanced(journalData);
      } catch {
        return NextResponse.json({ error: '전표 형식이 올바르지 않거나 차변/대변 합계가 일치하지 않습니다.' }, { status: 400 });
      }
    }

    if (!company_code_str) company_code_str = user_company_code;
    if (user_company_code !== company_code_str) {
      return NextResponse.json({ error: '🚨 [보안 거부] 타사 회계 전표 작성 권한이 없습니다.' }, { status: 403 });
    }

    if (journalData?.date) {
      await assertMonthOpen(adminDb, company_code_str, journalData.date);
    }

    const companyRef = adminDb.collection('Companies').doc(company_code_str);
    const journalId = uuidv4();
    let objectKey = '';

    if (idempotencyKey) {
      const idempotencyDoc = await adminDb.collection('IdempotencyKeys').doc(idempotencyKey).get();
      if (idempotencyDoc.exists) return NextResponse.json({ error: 'Duplicate request detected' }, { status: 409 });
    }

    if (file) {
      const companyDoc = await companyRef.get();
      if (!companyDoc.exists) return NextResponse.json({ error: 'Company not found' }, { status: 404 });
      const currentBalance = await getBalanceForPrecheck(adminDb, company_code_str);
      if (currentBalance < 100) {
        return NextResponse.json({ error: '영수증 원본 보관을 위한 잔여 코인(100코인)이 부족합니다.' }, { status: 402 });
      }
      const buffer = Buffer.from(await file.arrayBuffer());
      const now = new Date();
      const ym = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}`;
      objectKey = `${company_code_str}/receipts/${ym}/${journalId}.jpg`;

      let s3Retries = 3;
      while (s3Retries > 0) {
        try {
          await r2Client.send(new PutObjectCommand({
            Bucket: process.env.R2_BUCKET_NAME || 'cobil-receipts', Key: objectKey,
            Body: buffer, ContentLength: buffer.length, ContentType: file.type || 'image/jpeg',
          }));
          break;
        } catch (uploadError: any) {
          s3Retries--;
          if (s3Retries === 0) throw new Error(`R2 Upload failed after retries: ${uploadError.message}`);
          await new Promise(r => setTimeout(r, 1000));
        }
      }

      await adminDb.runTransaction(async (t) => {
        const idempotencyRef = idempotencyKey ? adminDb.collection('IdempotencyKeys').doc(idempotencyKey) : null;
        if (idempotencyRef && (await t.get(idempotencyRef)).exists) {
          throw new Error('Duplicate request detected during transaction');
        }
        const tokenState = await readTokenState(t, adminDb, company_code_str);
        if (tokenState.balance < 100) throw new Error('Insufficient coins during transaction');

        if (idempotencyRef) {
          const expireAt = new Date();
          expireAt.setDate(expireAt.getDate() + 1);
          t.set(idempotencyRef, { created_at: FieldValue.serverTimestamp(), expireAt, company_code: company_code_str });
        }
        writeConsume(t, adminDb, tokenState, {
          amount: 100, type: 'RECEIPT_OCR_STORAGE', description: '영수증 전표 OCR 및 원본 스토리지 적재',
          uid: verifiedUid, ref: { type: 'JOURNAL_ENTRY', id: journalId }, usage: { feature: 'journal_ocr', meta: { journalId } },
        });
      });
    }

    const newEntryRef = companyRef.collection('JournalEntries').doc(journalId);
    const userDoc = await adminDb.collection('Users').doc(verifiedUid).get();
    const userData = userDoc.data() || {};

    await newEntryRef.set({
      id: journalId, ...journalData, r2_object_key: objectKey || null,
      created_at: FieldValue.serverTimestamp(), created_by: verifiedUid,
      creator_name: userData.name || userData.user_name || '관리자',
    });

    return NextResponse.json({ success: true, id: journalId });
  } catch (error: any) {
    console.error('OCR Submit Error:', error);
    if (error instanceof AccountingMonthLockedError || error?.code === 'ACCOUNTING_MONTH_LOCKED') {
      return NextResponse.json(
        { error: `${error.month}은 회계 마감된 달입니다`, code: 'ACCOUNTING_MONTH_LOCKED' },
        { status: 409 }
      );
    }
    if (error.code === 'INSUFFICIENT_TOKENS' || error.message === 'Insufficient coins during transaction') {
      return NextResponse.json({ error: '영수증 원본 보관을 위한 잔여 코인(100코인)이 부족합니다.' }, { status: 402 });
    }
    if (error.message === 'Duplicate request detected during transaction') {
      return NextResponse.json({ error: 'Duplicate request detected' }, { status: 409 });
    }
    return apiError(error, '서버 내부 오류가 발생했습니다.', 500);
  }
}
