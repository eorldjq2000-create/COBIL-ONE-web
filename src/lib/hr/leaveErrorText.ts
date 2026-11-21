export function leaveErrorText(t: (k: string) => string, code: string | null | undefined): string {
  switch (code) {
    case 'EMPLOYEE_NOT_FOUND':
      return t('직원 정보가 연결되지 않았습니다. 인사 담당에게 문의하세요.');
    case 'LEAVE_RANGE_INVALID':
      return t('종료일이 시작일보다 앞설 수 없습니다.');
    case 'LEAVE_UNITS_INVALID':
      return t('하루는 1~8시간, 여러 날은 8시간 단위로 입력하세요.');
    case 'LEAVE_CROSSES_GRANT_PERIOD':
      return t('연차 사용 기간을 넘는 날짜입니다. 기간 안에서 나눠 신청하세요.');
    case 'LEAVE_BALANCE_INSUFFICIENT':
      return t('남은 연차가 부족합니다.');
    case 'LEAVE_PERIOD_CLOSED':
      return t('마감한 달이라 처리할 수 없습니다.');
    case 'INVALID_LEAVE_POLICY':
      return t('이 날짜에는 쓸 수 없는 휴가 종류입니다.');
    case 'LEAVE_TYPE_NOT_REQUESTABLE':
      return t('관리자가 등록하는 휴가 종류입니다. 인사 담당에게 문의하세요.');
    case 'LEAVE_HOLIDAYS_UNAVAILABLE':
      return t('공휴일 정보를 받지 못해 지금은 처리할 수 없습니다. 잠시 뒤 다시 시도하세요.');
    case 'LEAVE_SCOPE_MISMATCH':
      return t('신청의 지점이 직원 소속 지점과 다릅니다. 반려하고 직원이 다시 신청하게 하세요.');
    case 'INVALID_STATE':
      return t('이미 처리된 신청입니다. 목록을 새로 불러왔습니다.');
    case 'NOT_FOUND':
      return t('신청을 찾을 수 없습니다. 목록을 새로 불러왔습니다.');
    case 'ALREADY_CANCELLED':
      return t('이미 취소된 휴가입니다.');
    case 'CONFLICT':
      return t('처리할 수 없는 상태입니다. 이미 근태에 반영된 휴가일 수 있습니다.');
    case 'LEAVE_ADJUST_SELF_FORBIDDEN':
      return t('본인 연차는 직접 조정할 수 없습니다. 다른 인사 담당에게 요청하세요.');
    case 'FORBIDDEN':
      return t('권한이 없습니다.');
    case 'LEAVE_ACCRUAL_OFF':
      return t('연차 자동 계산이 꺼져 있어 조정할 수 없습니다.');
    case 'LEAVE_ADJUST_OUTSIDE_PERIOD':
      return t('이 날짜는 사용 기간 밖입니다. 기간 안의 날짜를 고르세요.');
    case 'LEAVE_MODE_LOCKED':
      return t('연차 원장 기록이 있어 방식을 바꿀 수 없습니다. 출근 기준은 바꿀 수 있습니다.');
    case 'LEAVE_SETTINGS_INVALID':
      return t('저장된 연차 설정을 읽을 수 없습니다. 관리자에게 문의하세요.');
    case 'VALIDATION_ERROR':
      return t('입력을 확인하세요.');
    case 'TRANSITION_NOT_ALLOWED':
      return t('이 상태에서는 할 수 없는 처리입니다. 목록을 새로 불러왔습니다.');
    default:
      return t('처리하지 못했습니다. 잠시 뒤 다시 시도하세요.');
  }
}
