import { NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { headers } from 'next/headers';
import { auth } from '@/lib/firebaseAdmin';
import crypto from 'crypto';

export interface AuditLogPayload {
  actionType: 'CREATE' | 'UPDATE' | 'DELETE' | 'APPROVAL' | 'LOGIN';
  targetModule: string;
  targetId: string;
  changesBefore?: any;
  changesAfter?: any;
  userIp?: string;
  userAgent?: string;
}

// WORM (Write Once Read Many) 무결성 체크섬 해시 생성 함수
function generateWORMHash(prevHash: string, payload: any, timestamp: string): string {
  const dataString = `${prevHash}|${JSON.stringify(payload)}|${timestamp}`;
  return crypto.createHash('sha256').update(dataString).digest('hex');
}

export async function POST(req: Request) {
  try {
    const authHeader = (await headers()).get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: '인증 헤더가 유효하지 않습니다.' }, { status: 401 });
    }

    const token = authHeader.split('Bearer ')[1];
    const decodedToken = await auth.verifyIdToken(token);
    const uid = decodedToken.uid;
    const companyCode = decodedToken.company_code;

    if (!companyCode) {
      return NextResponse.json({ error: '소속 회사 정보가 누락되었습니다.' }, { status: 403 });
    }

    const payload: AuditLogPayload = await req.json();

    if (!payload.actionType || !payload.targetModule || !payload.targetId) {
      return NextResponse.json({ error: '유효하지 않은 감사 로그 데이터입니다.' }, { status: 400 });
    }

    const logsRef = db.collection('Companies').doc(companyCode).collection('WORM_Audit_Logs');
    
    // 1. 이전 감사 로그의 무결성 체인 해시 조회
    const lastLogSnap = await logsRef.orderBy('timestamp', 'desc').limit(1).get();
    let previousHash = '0000000000000000000000000000000000000000000000000000000000000000';
    if (!lastLogSnap.empty) {
      previousHash = lastLogSnap.docs[0].data().worm_hash || previousHash;
    }

    const timestamp = new Date().toISOString();
    const wormHash = generateWORMHash(previousHash, payload, timestamp);

    // 2. WORM 사양 감사 로그 기록 (수정/삭제 불가 규격)
    const logDocRef = await logsRef.add({
      ...payload,
      operator_uid: uid,
      timestamp,
      previous_hash: previousHash,
      worm_hash: wormHash,
      is_locked: true, // WORM 영구 잠금 플래그
    });

    return NextResponse.json({
      success: true,
      logId: logDocRef.id,
      wormHash,
    });
  } catch (error: any) {
    console.error('[WORM Audit Log API Error]:', error);
    return NextResponse.json({ error: error.message || '감사 로그 적재 실패' }, { status: 500 });
  }
}
