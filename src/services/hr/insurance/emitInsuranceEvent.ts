import { toKstDateString, toKstDateTimeString } from '@/lib/kst';
import {
  isValidDateString,
  addOneDayUtc,
  isRestrictedWorkType,
} from '@/lib/hr/insurance/eventRules.logic';
import { docBranchUid } from '@/lib/branch/docBranch';
import type {
  InsuranceEvent,
  InsuranceEventSource,
  InsuranceEventType,
} from '@/lib/hr/insurance/types';

export interface EmitInsuranceEventParams {
  type: InsuranceEventType;
  cc: string;
  uid: string;
  name: string;
  date?: string | null;
  source: InsuranceEventSource;
  workType?: string | null;
  actor?: any;
}

/**
 * 입사·퇴사 4대보험 취득/상실 이벤트 기록 헬퍼
 * - HI1 규칙 + create 적용 (멱등성 보장)
 * - 이미 존재하는 경우 무시
 * - 절대 throw 하지 않음 (내부 try/catch 및 고정문구 로깅)
 */
export async function emitInsuranceEvent(
  db: any,
  params: EmitInsuranceEventParams
): Promise<void> {
  try {
    const { type, cc, uid, name, date, source, workType, actor } = params;
    if (!cc || !uid || !db) {
      return;
    }

    let eventDate: string;
    let reason_code = '';

    if (type === 'ACQUIRE') {
      // HI1 규칙: 근무형태가 제한 대상(퇴직자, 프리랜서, 알바)이면 이벤트 생성 안 함
      if (workType && isRestrictedWorkType(workType)) {
        return;
      }
      // join_date 없음 -> 오늘 KST
      eventDate = date && isValidDateString(date) ? date : toKstDateString();
      reason_code = '1';
    } else if (type === 'LOSE') {
      // 상실일 = 퇴사일 다음 날 (기본 퇴사일 = 오늘 KST)
      const leaveDate = date && isValidDateString(date) ? date : toKstDateString();
      eventDate = addOneDayUtc(leaveDate) || leaveDate;
      reason_code = '11';
    } else {
      return;
    }

    const eventId = `${type}_${uid}_${eventDate}`;
    const branch_uid = docBranchUid({
      source: { branch_uid: actor?.branch_uid },
      actor,
    });

    const eventData: InsuranceEvent = {
      id: eventId,
      type,
      uid,
      employee_name: name || '',
      event_date: eventDate,
      reason_code,
      source,
      filing_state: 'DRAFT',
      exported_at: null,
      layoutVerified: false,
      branch_uid,
      created_at: toKstDateTimeString(),
    };

    const docRef = db
      .collection('Companies')
      .doc(cc)
      .collection('InsuranceEvents')
      .doc(eventId);

    await docRef.create(eventData);
  } catch (err: any) {
    const msg = String(err?.message || '');
    const isAlreadyExists =
      err?.code === 6 ||
      err?.code === 'already-exists' ||
      msg.includes('ALREADY_EXISTS') ||
      msg.includes('already exists');

    if (isAlreadyExists) {
      // 이미 있으면 무시
      return;
    }

    // 절대 throw 하지 않음. 고정문구만 출력 (에러 객체 미출력)
    console.error('[INSURANCE_EVENT]', '이벤트 기록 실패');
  }
}
