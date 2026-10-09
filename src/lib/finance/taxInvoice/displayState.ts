import { readInvoiceFields } from './schema';

export type DisplayTone =
  | 'default'
  | 'info'
  | 'success'
  | 'warning'
  | 'danger'
  | 'neutral';

export interface TaxInvoiceDisplayStateResult {
  label: string;
  tone: DisplayTone;
  isLedgerCounted: boolean;
}

/**
 * 승인번호에서 하이픈/공백을 제거하고 앞 8자리를 반환합니다.
 */
function extractConfirmNoPrefix(confirmNo?: string): string {
  if (!confirmNo) return '';
  const clean = confirmNo.replace(/[-\s]/g, '');
  return clean.slice(0, 8);
}

/**
 * 전자세금계산서 화면 표시 상태 순수 함수 (T12)
 * - §5 T12 상태 표시 규격 및 옛 문서 회귀 0 보장
 */
export function taxInvoiceDisplayState(
  rawDoc: Record<string, unknown> | null | undefined
): TaxInvoiceDisplayStateResult {
  const fields = readInvoiceFields(rawDoc);

  // 1. 시험 발행 (mock, test) -> 부가세 장부 제외
  if (fields.provider_env === 'mock' || fields.provider_env === 'test') {
    return {
      label: '시험 발행',
      tone: 'warning',
      isLedgerCounted: false,
    };
  }

  // 2. 승인번호 충돌 (D36)
  if (fields.reconcile_state === 'CONFIRM_CONFLICT') {
    return {
      label: '승인번호 충돌 — 대사 필요',
      tone: 'danger',
      isLedgerCounted: true,
    };
  }

  // 3. 역발행 상태
  if (fields.reverse_state === 'REFUSED' || fields.reverse_state === 'CANCELED') {
    return {
      label: '역발행 거부·취소',
      tone: 'neutral',
      isLedgerCounted: false,
    };
  }
  if (fields.reverse_state === 'REQUESTED') {
    return {
      label: '공급자 발행 대기',
      tone: 'info',
      isLedgerCounted: false,
    };
  }

  // 4. 결과 불명 격리 (D30)
  if (fields.issue_state === 'UNKNOWN_REVIEW') {
    return {
      label: '발행 확인 필요(자동 확인 실패 — 관리자 확인)',
      tone: 'danger',
      isLedgerCounted: true,
    };
  }

  // 5. 발행 자체 실패
  if (fields.issue_state === 'FAILED') {
    return {
      label: '발행 실패',
      tone: 'danger',
      isLedgerCounted: false,
    };
  }

  // 6. 국세청 전송 상태 (nts_status)
  if (fields.nts_status === 'SUCCESS') {
    const prefix8 = extractConfirmNoPrefix(fields.nts_confirm_no);
    const label = prefix8 ? `국세청 전송 완료 ${prefix8}` : '국세청 전송 완료';
    return {
      label,
      tone: 'success',
      isLedgerCounted: true,
    };
  }

  if (fields.nts_status === 'EXTERNAL') {
    return {
      label: '발행 완료(수기 확인)',
      tone: 'success',
      isLedgerCounted: true,
    };
  }

  if (fields.nts_status === 'WAITING' || fields.nts_status === 'SENT') {
    return {
      label: '국세청 전송 대기',
      tone: 'info',
      isLedgerCounted: true,
    };
  }

  if (fields.nts_status === 'FAILED') {
    return {
      label: '국세청 전송 실패',
      tone: 'danger',
      isLedgerCounted: true,
    };
  }

  // 7. 발행 진행 중 (issue_state)
  if (fields.issue_state === 'PENDING' || fields.issue_state === 'UNKNOWN') {
    return {
      label: '발행 확인 중',
      tone: 'warning',
      isLedgerCounted: true,
    };
  }

  // 8. 옛 문서 (새 필드 없는 기존 문서) 회귀 0 보장
  // status 앞뒤 공백은 trim 뒤 판정 (F12, F13 근거)
  const trimmedStatus = typeof fields.status === 'string' ? fields.status.trim() : '';

  if (trimmedStatus === 'SUCCESS') {
    // F13: vatLedgerRows.ts 업로드 대체 경로
    return {
      label: '완료',
      tone: 'success',
      isLedgerCounted: true,
    };
  }

  if (trimmedStatus === 'ISSUE_PENDING') {
    // F12: TaxFinanceContent.tsx 기존 내부 기록 대장
    return {
      label: '국세청 미전송(내부 기록)',
      tone: 'warning',
      isLedgerCounted: true,
    };
  }

  if (trimmedStatus) {
    // 그 밖의 옛 status 는 옛 색(F12: emerald -> tone: 'success') 유지
    return {
      label: trimmedStatus,
      tone: 'success',
      isLedgerCounted: true,
    };
  }

  // status 없음: 옛 화면과 같은 빈 표시 (F12 빈칸 '', F13 '-', 새 문구 금지, 옛 색 emerald 유지)
  return {
    label: '',
    tone: 'success',
    isLedgerCounted: true,
  };
}
