import { db } from '@/lib/firebaseAdmin';
import crypto from 'crypto';

export interface WORMLogInput {
  company_code: string;
  operator_uid: string;
  actionType: 'CREATE' | 'UPDATE' | 'DELETE' | 'APPROVAL' | 'LOGIN' | 'ASSIGN_MEMBERS' | 'UPDATE_ALLOWED_MODULES';
  targetModule: string;
  targetId: string;
  reason?: string;
  changesBefore?: any;
  changesAfter?: any;
  before_state?: any;
  after_state?: any;
  userIp?: string;
  userAgent?: string;
}

/**
 * undefined 값(중첩 객체/배열 포함)을 재귀적으로 제거하여 Firestore 저장 에러를 방지하고 해시 무결성을 유지합니다.
 */
export function stripUndefined<T>(obj: T): T {
  if (obj === null || typeof obj !== 'object') {
    return obj;
  }
  if (Array.isArray(obj)) {
    return obj.map(stripUndefined) as unknown as T;
  }
  const proto = Object.getPrototypeOf(obj);
  if (proto !== Object.prototype && proto !== null) {
    return obj;
  }
  const result: Record<string, any> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      result[key] = stripUndefined(value);
    }
  }
  return result as T;
}

// WORM (Write Once Read Many) 무결성 체크섬 해시 생성 함수
export function generateWORMHash(prevHash: string, payload: any, timestamp: string): string {
  const dataString = `${prevHash}|${JSON.stringify(payload)}|${timestamp}`;
  return crypto.createHash('sha256').update(dataString).digest('hex');
}

/**
 * WORM 감사 로그 공용 기록 함수
 * - Companies/{company_code}/WORM_Audit_Logs 하위에 해시체인이 적용된 감사로그를 원자적/순차적으로 기록합니다.
 */
export async function logWORMEvent(input: WORMLogInput): Promise<{ logId: string; wormHash: string }> {
  const { company_code, operator_uid, ...rawPayloadData } = input;
  const payloadData = stripUndefined(rawPayloadData);
  const logsRef = db.collection('Companies').doc(company_code).collection('WORM_Audit_Logs');

  // 1. 이전 감사 로그의 무결성 체인 해시 조회
  const lastLogSnap = await logsRef.orderBy('timestamp', 'desc').limit(1).get();
  let previousHash = '0000000000000000000000000000000000000000000000000000000000000000';
  if (!lastLogSnap.empty) {
    previousHash = lastLogSnap.docs[0].data().worm_hash || previousHash;
  }

  const timestamp = new Date().toISOString();
  const wormHash = generateWORMHash(previousHash, payloadData, timestamp);

  // 2. WORM 사양 감사 로그 기록 (수정/삭제 불가 규격)
  const logDocRef = await logsRef.add({
    ...payloadData,
    operator_uid,
    timestamp,
    previous_hash: previousHash,
    worm_hash: wormHash,
    is_locked: true, // WORM 영구 잠금 플래그
  });

  return {
    logId: logDocRef.id,
    wormHash,
  };
}
