import { readInvoiceFields, NtsStatus, IssueState, ReverseState } from './schema';

export interface ProviderStateInput {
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
 * 팝빌(공급자) 상태 조회 결과 반영 및 전이 순수 함수 (T8, D30, D36)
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

  // 1. SUCCESS / EXTERNAL 뒤 WAITING/SENT 무시 (되돌리지 않음)
  const isCurrentlyFinished = current.nts_status === 'SUCCESS' || current.nts_status === 'EXTERNAL';
  if (isCurrentlyFinished && (providerInfo.ntsStatus === 'WAITING' || providerInfo.ntsStatus === 'SENT')) {
    flags.ignored = true;
    return { nextDoc, flags };
  }

  // 2. 결과 불명 처리 (D30: notFound 만으로 FAILED 금지)
  if (providerInfo.notFound) {
    if (providerInfo.explicitRejection) {
      nextDoc.issue_state = 'FAILED' as IssueState;
      flags.shouldPromptReissue = true;
    } else {
      const elapsed = providerInfo.elapsedMinutes ?? 0;
      if (elapsed >= 30) {
        nextDoc.issue_state = 'UNKNOWN_REVIEW' as IssueState;
      } else {
        nextDoc.issue_state = 'UNKNOWN' as IssueState;
      }
    }
    return { nextDoc, flags };
  }

  // 3. 승인번호 충돌 처리 (D36: 공급자 성공 보존 + 대사 필요)
  if (providerInfo.confirmConflict) {
    nextDoc.reconcile_state = 'CONFIRM_CONFLICT';
    flags.isConflict = true;
  }

  // 4. 역발행 상태 전이 및 매입 전표 생성 플래그 (D14)
  if (providerInfo.reverse) {
    nextDoc.reverse_state = providerInfo.reverse;
    const isReverseInvoice = current.issue_type === 'REVERSE' || !!current.reverse_state;
    if (isReverseInvoice && providerInfo.reverse === 'ISSUED' && current.reverse_state !== 'ISSUED') {
      flags.shouldCreatePurchaseLedger = true;
    }
  }

  // 5. 국세청 전송 상태 반영
  if (providerInfo.ntsStatus) {
    nextDoc.nts_status = providerInfo.ntsStatus;
    if (providerInfo.ntsStatus === 'FAILED') {
      flags.shouldPromptReissue = true;
    }
    // 국세청 전송 단계에 도달하면 우리 측 호출은 성공으로 확정
    nextDoc.issue_state = 'ISSUED' as IssueState;
  }

  // 6. 승인번호 기록
  if (providerInfo.ntsConfirmNum) {
    nextDoc.nts_confirm_no = providerInfo.ntsConfirmNum;
  }

  return { nextDoc, flags };
}
