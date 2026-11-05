import { readInvoiceFields, NtsStatus, IssueState, ReverseState } from './schema';

export interface ProviderStateInput {
  found?: boolean;
  notFound?: boolean;
  elapsedMinutes?: number;
  ntsStatus?: NtsStatus;
  ntsConfirmNum?: string;
  reverse?: ReverseState;
  explicitRejection?: boolean;
  confirmConflict?: boolean;
}

export interface ProviderTransitionFlags {
  shouldCreatePurchaseLedger: boolean;
  shouldPromptReissue: boolean;
  isConflict: boolean;
  ignored: boolean;
}

export interface ApplyProviderStateResult {
  nextDoc: Record<string, unknown>;
  flags: ProviderTransitionFlags;
}

/**
 * 허용 전이 표 (단조 상태 기계 보장 - Opus 적대 검수 A 반영)
 * - 최종 상태(ISSUED, CANCELED, SUCCESS, FAILED)는 하위 상태로 역행하지 않는다.
 */
export const ALLOWED_ISSUE_STATE_TRANSITIONS: Record<string, readonly string[]> = {
  PENDING: ['PENDING', 'UNKNOWN', 'UNKNOWN_REVIEW', 'ISSUED', 'FAILED', 'CANCELED'],
  UNKNOWN: ['UNKNOWN', 'UNKNOWN_REVIEW', 'ISSUED', 'FAILED', 'CANCELED'],
  UNKNOWN_REVIEW: ['UNKNOWN_REVIEW', 'ISSUED', 'FAILED', 'CANCELED'],
  ISSUED: ['ISSUED', 'CANCELED'],
  CANCELED: ['CANCELED'],
  FAILED: ['FAILED'],
};

export const ALLOWED_NTS_STATUS_TRANSITIONS: Record<string, readonly string[]> = {
  NONE: ['WAITING', 'SENT', 'SUCCESS', 'FAILED', 'EXTERNAL'],
  WAITING: ['WAITING', 'SENT', 'SUCCESS', 'FAILED'],
  SENT: ['SENT', 'SUCCESS', 'FAILED'],
  SUCCESS: ['SUCCESS'], // 최종 terminal
  FAILED: ['FAILED'],   // 최종 terminal
  EXTERNAL: ['EXTERNAL'],
};

/**
 * 팝빌(공급자) 상태 조회 결과 반영 및 전이 순수 함수 (T8, D30, D36, attempt 2)
 */
export function applyProviderState(
  currentDoc: Record<string, unknown>,
  providerInfo: ProviderStateInput
): ApplyProviderStateResult {
  const current = readInvoiceFields(currentDoc);
  const nextDoc: Record<string, unknown> = { ...currentDoc };

  const flags: ProviderTransitionFlags = {
    shouldCreatePurchaseLedger: false,
    shouldPromptReissue: false,
    isConflict: false,
    ignored: false,
  };

  // 0. 모순 입력 방어 (found: true 와 notFound: true 동시 입력 시 상태 변화 0, ignored)
  if (providerInfo.found === true && providerInfo.notFound === true) {
    flags.ignored = true;
    return { nextDoc, flags };
  }

  const currentIssue = (currentDoc.issue_state ?? current.issue_state) as string | undefined;

  // 1. 단조화: ISSUED / CANCELED 는 notFound 등 불명 응답으로 절대 내려가지 않음 (그대로 반환)
  if (currentIssue === 'ISSUED' || currentIssue === 'CANCELED') {
    if (providerInfo.notFound) {
      flags.ignored = true;
      return { nextDoc, flags };
    }
  }

  // 2. 결과 불명 처리 (D30: notFound 만으로 FAILED 금지, UNKNOWN_REVIEW 는 UNKNOWN 으로 복귀 금지)
  if (providerInfo.notFound) {
    if (providerInfo.explicitRejection) {
      if (ALLOWED_ISSUE_STATE_TRANSITIONS[currentIssue ?? 'PENDING']?.includes('FAILED')) {
        nextDoc.issue_state = 'FAILED' as IssueState;
        flags.shouldPromptReissue = true;
      } else {
        flags.ignored = true;
      }
    } else {
      const elapsed = providerInfo.elapsedMinutes ?? 0;
      const isExpired7Days = elapsed >= 7 * 24 * 60; // 7일 경과 시 출구 제공

      if (isExpired7Days && ALLOWED_ISSUE_STATE_TRANSITIONS[currentIssue ?? 'PENDING']?.includes('FAILED')) {
        nextDoc.issue_state = 'FAILED' as IssueState;
        flags.shouldPromptReissue = true;
      } else if (currentIssue === 'UNKNOWN_REVIEW') {
        nextDoc.issue_state = 'UNKNOWN_REVIEW' as IssueState;
      } else if (currentIssue === 'PENDING' || currentIssue === 'UNKNOWN' || !currentIssue) {
        nextDoc.issue_state = (elapsed >= 30 ? 'UNKNOWN_REVIEW' : 'UNKNOWN') as IssueState;
      } else {
        flags.ignored = true;
      }
    }
    return { nextDoc, flags };
  }

  // 3. 발행 확인 명시 증거가 있을 때만 ISSUED 로 승격 (TT-F1)
  const hasIssuedEvidence =
    providerInfo.found === true ||
    providerInfo.notFound === false ||
    (typeof providerInfo.ntsConfirmNum === 'string' && providerInfo.ntsConfirmNum.trim().length > 0) ||
    providerInfo.ntsStatus === 'SENT' ||
    providerInfo.ntsStatus === 'SUCCESS';

  if (hasIssuedEvidence) {
    if (ALLOWED_ISSUE_STATE_TRANSITIONS[currentIssue ?? 'PENDING']?.includes('ISSUED')) {
      nextDoc.issue_state = 'ISSUED' as IssueState;
    }
  }

  // 4. 승인번호 충돌 처리 (D36: 공급자 성공 보존 + 대사 필요)
  if (providerInfo.confirmConflict) {
    nextDoc.reconcile_state = 'CONFIRM_CONFLICT';
    flags.isConflict = true;
  }

  // 5. 역발행 상태 전이 및 매입 전표 생성 플래그 (D14)
  if (providerInfo.reverse) {
    nextDoc.reverse_state = providerInfo.reverse;
    const isReverseInvoice = current.issue_type === 'REVERSE' || !!current.reverse_state;
    if (isReverseInvoice && providerInfo.reverse === 'ISSUED' && current.reverse_state !== 'ISSUED') {
      flags.shouldCreatePurchaseLedger = true;
    }
  }

  // 6. 국세청 전송 상태 반영 (단조: SUCCESS/FAILED 최종값 덮어쓰기 금지)
  if (providerInfo.ntsStatus) {
    const currentNts = current.nts_status ?? 'NONE';
    const allowed = ALLOWED_NTS_STATUS_TRANSITIONS[currentNts] ?? [];
    if (allowed.includes(providerInfo.ntsStatus)) {
      nextDoc.nts_status = providerInfo.ntsStatus;
      if (providerInfo.ntsStatus === 'FAILED') {
        flags.shouldPromptReissue = true;
      }
    } else {
      flags.ignored = true;
    }
  }

  // 7. 승인번호 기록
  if (providerInfo.ntsConfirmNum) {
    nextDoc.nts_confirm_no = providerInfo.ntsConfirmNum;
  }

  return { nextDoc, flags };
}
