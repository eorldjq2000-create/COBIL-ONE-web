import { db } from '@/lib/firebaseAdmin';
import crypto from 'crypto';

export interface WORMLogInput {
  company_code: string;
  operator_uid: string;
  actionType: 'CREATE' | 'UPDATE' | 'DELETE' | 'APPROVAL' | 'LOGIN' | 'ASSIGN_MEMBERS' | 'UPDATE_ALLOWED_MODULES' | 'ACCESS_LOG_SEAL' | 'ACCESS_LOG_REVIEW';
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
 * - tx 전달 시 동일 트랜잭션 내에서 실행되며, 생략 시 독립 트랜잭션으로 기록합니다.
 */
export async function logWORMEvent(input: WORMLogInput, tx?: any): Promise<{ logId: string; wormHash: string }> {
  const { company_code, operator_uid, ...rawPayloadData } = input;
  const payloadData = stripUndefined(rawPayloadData);
  const companyRef = db.collection('Companies').doc(company_code);
  const headRef = companyRef.collection('WORM_Chain').doc('head');
  const logsRef = companyRef.collection('WORM_Audit_Logs');

  const execute = async (t: any) => {
    // 1. 이전 감사 로그의 무결성 체인 해시 조회 (모든 get 은 쓰기 전에 실행)
    const headSnap = await t.get(headRef);
    let previousHash = '0000000000000000000000000000000000000000000000000000000000000000';

    if (headSnap.exists) {
      previousHash = headSnap.data()?.last_hash || previousHash;
    } else {
      const lastLogSnap = await t.get(logsRef.orderBy('timestamp', 'desc').limit(1));
      if (!lastLogSnap.empty) {
        previousHash = lastLogSnap.docs[0].data()?.worm_hash || previousHash;
      }
    }

    const timestamp = new Date().toISOString();
    const wormHash = generateWORMHash(previousHash, payloadData, timestamp);
    const newLogRef = logsRef.doc();

    // 2. WORM 감사 로그 및 체인 head 원자적 기록 (모든 쓰기 실행)
    t.set(newLogRef, {
      ...payloadData,
      operator_uid,
      timestamp,
      previous_hash: previousHash,
      worm_hash: wormHash,
      is_locked: true, // WORM 영구 잠금 플래그
    });

    t.set(headRef, {
      last_hash: wormHash,
      last_log_id: newLogRef.id,
      updated_at: timestamp,
    });

    return {
      logId: newLogRef.id,
      wormHash,
    };
  };

  if (tx) {
    return await execute(tx);
  }
  return await db.runTransaction(execute);
}
