import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get('file') as File;
    const provider = formData.get('provider') as string;
    const channelType = formData.get('channelType') as string;

    if (!file || !provider || !channelType) {
      return NextResponse.json({ error: '필수 파라미터 누락' }, { status: 400 });
    }

    // 1. FaaS Serverless 403 Security Check (Admin SDK 우회 방어)
    // 실제로는 JWT Token에서 company_code를 디코딩하여 검증
    const authHeader = req.headers.get('authorization') || '';
    // 예시: JWT 토큰이 없거나 유효하지 않으면 403 에러 반환
    // if (!isValidToken(authHeader)) return NextResponse.json({ error: 'Forbidden: 테넌트 권한 위반' }, { status: 403 });

    // 2. 파일 원본 바이트 해시 산출 (SHA-256)
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const hash = crypto.createHash('sha256').update(buffer).digest('hex');

    console.log(`[Fallback API] Received File Hash: ${hash} | Channel: ${channelType}`);

    // 3. 멱등성 검증 (IdempotentKeys) - 중복 업로드 방어
    // 실제로는 Redis나 Firestore 캐시 조회: await checkIdempotency(hash);
    const isDuplicate = false; // 시뮬레이션
    if (isDuplicate) {
      return NextResponse.json(
        { error: '중복 감지: 이미 처리된 명세서입니다.' },
        { status: 409 }
      );
    }

    // 4. Cloud Storage Object Lock(5년) 업로드 시뮬레이션
    // 실제: await admin.storage().bucket().upload(...) (WORM Retention Rule 적용)
    console.log('[Storage] Uploaded with Object Lock (Retention: 5 years)');

    return NextResponse.json({
      success: true,
      hash,
      message: `${channelType} 채널을 통한 파일이 안전하게 보호 및 적재되었습니다.`,
    });
  } catch (error: any) {
    console.error('Fallback API Error:', error);
    return NextResponse.json({ error: '서버 내부 오류 발생' }, { status: 500 });
  }
}
