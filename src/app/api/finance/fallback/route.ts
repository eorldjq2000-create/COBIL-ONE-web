import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import crypto from 'crypto';
import { validateSpreadsheetFile } from './types';
import {
  uploadToR2Storage,
  recordRejectedAuditLog,
  recordSuccessAuditLog,
} from './services/storageAndAudit';
import {
  processBankFallback,
  processCardFallback,
  processVatFallback,
} from './services/channelProcessors';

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
      return NextResponse.json(
        { error: '재무 쓰기 권한이 없습니다. (권한: canWriteFinance)' },
        { status: 403 }
      );
    }

    const formData = await req.formData();
    const file = formData.get('file') as File;
    const provider = formData.get('provider') as string;
    const channelType = formData.get('channelType') as string;

    if (!file || !provider || !channelType) {
      return NextResponse.json({ error: '필수 파라미터 누락' }, { status: 400 });
    }

    // 1. 파일 원본 바이트 해시 산출 (SHA-256) 및 파일 검증 (Magic bytes 포함)
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const validationError = validateSpreadsheetFile(file, buffer);
    if (validationError) {
      const timestamp = new Date().toISOString();
      await recordRejectedAuditLog({
        userCompanyCode,
        provider,
        channelType,
        fileName: file.name,
        fileSize: file.size,
        reason: validationError,
        operatorUid: uid,
        timestamp,
      });

      return NextResponse.json({ error: validationError }, { status: 400 });
    }

    const hash = crypto.createHash('sha256').update(buffer).digest('hex');

    // 2. R2 Object Lock 5년 보존 스토리지 원본 업로드 (실패 시 즉시 500 에러 차단)
    const yyyy = new Date().getFullYear();
    const mm = String(new Date().getMonth() + 1).padStart(2, '0');
    const objectKey = `${userCompanyCode}/finance-fallback/${channelType.toLowerCase()}/${yyyy}/${mm}/${hash}_${file.name}`;

    try {
      await uploadToR2Storage(buffer, objectKey, file.type);
    } catch (uploadErr: any) {
      console.error('R2 Storage Upload Failed:', uploadErr);
      return NextResponse.json({
        error: `R2 WORM 스토리지 적재 실패: ${uploadErr.message || '스토리지 연결 오류'}. R2_ACCOUNT_ID 및 인증 키를 확인하세요.`,
      }, { status: 500 });
    }

    // 3. 멱등성 검증 (Idempotent_Hashes) - 중복 업로드 방어
    const hashDocRef = db.collection('Companies').doc(userCompanyCode).collection('Idempotent_Hashes').doc(hash);
    const hashDocSnap = await hashDocRef.get();

    if (hashDocSnap.exists) {
      return NextResponse.json(
        { error: '중복 감지: 이미 처리된 명세서(파일)입니다.' },
        { status: 409 }
      );
    }

    const timestamp = new Date().toISOString();

    // 멱등성 해시 저장
    await hashDocRef.set({
      channelType,
      provider,
      fileName: file.name,
      fileSize: file.size,
      fileObjectKey: objectKey,
      uploadedBy: uid,
      created_at: timestamp,
    });

    // 4. 채널별 거래내역 실제 파싱 및 실데이터 반영 (파싱 불가 시 가짜 데이터 생성 없이 422 반환)
    try {
      if (channelType === 'MANUAL_BANK') {
        await processBankFallback({
          userCompanyCode,
          buffer,
          provider,
          objectKey,
          hash,
          timestamp,
          fileName: file.name,
        });
      } else if (channelType === 'MANUAL_CARD') {
        await processCardFallback({
          userCompanyCode,
          buffer,
          objectKey,
          hash,
          timestamp,
          fileName: file.name,
          uid,
        });
      } else if (channelType === 'MANUAL_VAT') {
        await processVatFallback({
          userCompanyCode,
          buffer,
          objectKey,
          hash,
          timestamp,
          fileName: file.name,
          uid,
        });
      }
    } catch (processErr: any) {
      console.error('Fallback channel processing failed:', processErr);
      await recordRejectedAuditLog({
        userCompanyCode,
        provider,
        channelType,
        fileName: file.name,
        fileSize: file.size,
        reason: processErr.message || 'PARSE_EMPTY: 파싱 실패',
        operatorUid: uid,
        timestamp,
      });

      return NextResponse.json(
        { error: processErr.message || '파싱 가능한 거래 데이터가 없습니다. 파일 형식을 확인해주세요.' },
        { status: 422 }
      );
    }

    // 5. AuditTrailLogs WORM 감사 로그 기록
    await recordSuccessAuditLog({
      userCompanyCode,
      hash,
      provider,
      channelType,
      fileName: file.name,
      objectKey,
      operatorUid: uid,
      timestamp,
    });

    return NextResponse.json({
      success: true,
      hash,
      objectKey,
      message: `${channelType} 채널 파일 원본이 R2 스토리지에 적재되고 실데이터에 반영되었습니다.`,
    });
  } catch (error: any) {
    console.error('Fallback API Error:', error);
    return NextResponse.json({ error: error.message || '서버 내부 오류 발생' }, { status: 500 });
  }
}
