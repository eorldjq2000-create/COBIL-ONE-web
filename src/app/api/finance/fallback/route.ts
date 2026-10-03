import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { apiError } from '@/lib/apiErrorResponse';
import { validateSpreadsheetFile } from './types';
import {
  processBankFallback,
  processCardFallback,
  processVatFallback,
} from './services/channelProcessors';
import {
  uploadToR2Storage,
  recordRejectedAuditLog,
  recordSuccessAuditLog,
} from './services/storageAndAudit';

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json(
        { error: authResult.error || 'Unauthorized' },
        { status: authResult.status || 401 }
      );
    }
    const uid = authResult.uid;
    const userCompanyCode = authResult.userData.company_code;
    if (!userCompanyCode) {
      return NextResponse.json({ error: '소속 회사 정보가 누락되었습니다.' }, { status: 403 });
    }

    const isMasterOrAdmin = authResult.userData.role === 'master' || authResult.userData.role === 'admin';
    const canWrite = isMasterOrAdmin || (await checkWritePermission(uid, userCompanyCode, 'canWriteFinance', db));
    if (!canWrite) {
      return NextResponse.json({ error: '재무 쓰기 권한이 없습니다. (권한: canWriteFinance)' }, { status: 403 });
    }

    const formData = await req.formData();
    const file = formData.get('file') as File;
    const provider = formData.get('provider') as string;
    const channelType = formData.get('channelType') as string;
    const rawAccountId = (formData.get('account_id') as string) || (formData.get('accountId') as string) || '';
    const account_id = rawAccountId.trim();
    if (!file || !provider || !channelType) {
      return NextResponse.json({ error: '필수 파라미터 누락' }, { status: 400 });
    }

    if (channelType === 'MANUAL_BANK' && account_id) {
      const accDoc = await db.collection('Companies').doc(userCompanyCode).collection('BankAccounts').doc(account_id).get();
      if (!accDoc.exists) {
        return NextResponse.json({ error: '존재하지 않는 계좌입니다.' }, { status: 404 });
      }
    }

    // 1. 파일 원본 검증 (Magic bytes 포함) 및 해시 산출
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const validationError = validateSpreadsheetFile(file, buffer);
    if (validationError) {
      const timestamp = new Date().toISOString();
      await recordRejectedAuditLog({
        userCompanyCode, provider, channelType, fileName: file.name, fileSize: file.size,
        reason: validationError, operatorUid: uid, timestamp,
      });
      return NextResponse.json({ error: validationError }, { status: 400 });
    }

    const hash = crypto.createHash('sha256').update(buffer).digest('hex');
    const timestamp = new Date().toISOString();
    const yyyy = new Date().getFullYear();
    const mm = String(new Date().getMonth() + 1).padStart(2, '0');
    const objectKey = `${userCompanyCode}/finance-fallback/${channelType.toLowerCase()}/${yyyy}/${mm}/${hash}_${file.name}`;

    // 2. 멱등성 검증 및 원자적 예약 (Idempotent_Hashes) - R2 업로드 전 트랜잭션으로 중복 차단 & PENDING 생성
    const hashDocRef = db.collection('Companies').doc(userCompanyCode).collection('Idempotent_Hashes').doc(hash);
    try {
      await db.runTransaction(async (transaction: FirebaseFirestore.Transaction) => {
        const hashDocSnap = await transaction.get(hashDocRef as unknown as FirebaseFirestore.DocumentReference);
        if (hashDocSnap.exists) {
          const prevData = typeof hashDocSnap.data === 'function' ? hashDocSnap.data() : undefined;
          const prevStatus = prevData?.status;
          if (prevStatus !== 'FAILED') {
            throw new Error('DUPLICATE_FILE');
          }
        }
        transaction.set(hashDocRef, {
          channelType, provider, fileName: file.name, fileSize: file.size,
          fileObjectKey: objectKey, uploadedBy: uid, status: 'PENDING', created_at: timestamp,
        });
      });
    } catch (txErr: any) {
      if (txErr.message === 'DUPLICATE_FILE') {
        return NextResponse.json({ error: '중복 감지: 이미 처리된 명세서(파일)입니다.' }, { status: 409 });
      }
      throw txErr;
    }

    // 3. R2 WORM 스토리지 원본 업로드
    try {
      await uploadToR2Storage(buffer, objectKey, file.type);
    } catch (uploadErr: any) {
      console.error('R2 Storage Upload Failed:', uploadErr);
      const errorMsg = `R2 WORM 스토리지 적재 실패: ${uploadErr.message || '스토리지 연결 오류'}. R2_ACCOUNT_ID 및 인증 키를 확인하세요.`;
      await hashDocRef.set({ status: 'FAILED', errorReason: errorMsg, updated_at: new Date().toISOString() }, { merge: true });
      await recordRejectedAuditLog({
        userCompanyCode, provider, channelType, fileName: file.name, fileSize: file.size,
        reason: errorMsg, operatorUid: uid, timestamp,
      });
      return NextResponse.json({ error: errorMsg }, { status: 500 });
    }

    // 4. 채널별 파싱 및 실데이터 반영
    let vatResult: any = null;
    let bankResult: any = null;
    try {
      if (channelType === 'MANUAL_BANK') {
        bankResult = await processBankFallback({
          userCompanyCode, buffer, provider, objectKey, hash, timestamp, fileName: file.name,
          account_id, updateBalance: false,
        });
      } else if (channelType === 'MANUAL_CARD') {
        await processCardFallback({ userCompanyCode, buffer, objectKey, hash, timestamp, fileName: file.name, uid });
      } else if (channelType === 'MANUAL_VAT') {
        vatResult = await processVatFallback({ userCompanyCode, buffer, objectKey, hash, timestamp, fileName: file.name, uid });
      }
    } catch (processErr: any) {
      console.error('Fallback channel processing failed:', processErr);
      const failReason = processErr.message || 'PARSE_EMPTY: 파싱 실패';
      await hashDocRef.set({
        status: 'FAILED', errorReason: failReason,
        committedCount: processErr.committedCount ?? 0, committedBatches: processErr.committedBatches ?? 0,
        updated_at: new Date().toISOString(),
      }, { merge: true });
      await recordRejectedAuditLog({
        userCompanyCode, provider, channelType, fileName: file.name, fileSize: file.size,
        reason: failReason, operatorUid: uid, timestamp,
      });
      return NextResponse.json({ error: failReason }, { status: 422 });
    }

    // 5. 완료 상태 업데이트 및 WORM 감사 로그 기록
    await hashDocRef.set({ status: 'COMPLETED', updated_at: new Date().toISOString() }, { merge: true });
    await recordSuccessAuditLog({
      userCompanyCode, hash, provider, channelType, fileName: file.name, objectKey, operatorUid: uid, timestamp,
    });

    const responsePayload: Record<string, any> = {
      success: true, hash, objectKey,
      message: `${channelType} 채널 파일 원본이 R2 스토리지에 적재되고 실데이터에 반영되었습니다.`,
    };
    if (channelType === 'MANUAL_VAT' && vatResult && typeof vatResult.journal_skipped === 'number') {
      responsePayload.journal_skipped = vatResult.journal_skipped;
    }
    if (channelType === 'MANUAL_BANK' && bankResult) {
      responsePayload.newCount = bankResult.newCount ?? 0;
      responsePayload.skippedCount = bankResult.skippedCount ?? 0;
      responsePayload.invalidDateCount = bankResult.invalidDateCount ?? 0;
      responsePayload.duplicateOccurrenceCount = bankResult.duplicateOccurrenceCount ?? 0;
      responsePayload.failedRows = bankResult.failedRows ?? [];
      responsePayload.newTransactions = bankResult.newCount ?? 0;
      responsePayload.skippedTransactions = bankResult.skippedCount ?? 0;
    }

    return NextResponse.json(responsePayload);
  } catch (error: any) {
    return apiError(error);
  }
}
