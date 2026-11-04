/**
 * 고객 포털 서버 오류 코드 한국어 문구 매핑 (설계 §2, P-4b1)
 * 서버 에러 원문은 보안상 화면에 노출하지 않고 사용자 친화적 문구로 변환합니다.
 */
export function getPortalErrorMessage(code?: string | null): string {
  if (!code) {
    return '일시적인 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.';
  }

  switch (code) {
    case 'INVALID_CREDENTIALS':
      return '이메일 또는 비밀번호가 올바르지 않습니다.';
    case 'RATE_LIMITED':
      return '요청 횟수를 초과했습니다. 잠시 후 다시 시도해 주세요.';
    case 'ACCOUNT_LOCKED':
      return '계정이 일시적으로 잠겼습니다. 나중에 다시 시도해 주세요.';
    case 'LOCKED':
      return '비밀번호 입력 시도 횟수를 초과하여 계정이 잠겼습니다.';
    case 'TOO_MANY_REQUESTS':
      return '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.';
    case 'SAME_PASSWORD':
      return '현재 비밀번호와 다른 새 비밀번호를 입력해 주세요.';
    case 'PASSWORD_INVALID':
      return '새 비밀번호가 규칙에 맞지 않습니다.';
    case 'CREDENTIAL_CHANGED':
      return '인증 정보가 변경되었습니다. 다시 로그인해 주세요.';
    case 'COMPANY_INACTIVE':
      return '사용이 중지된 계정입니다. 판매 회사 담당자에게 문의하세요.';
    case 'COMPANY_SUSPENDED':
      return '사용이 중지된 계정입니다. 판매 회사 담당자에게 문의하세요.';
    case 'CLIENT_INACTIVE':
      return '거래처 정보가 비활성 상태입니다.';
    case 'ACCOUNT_DISABLED':
      return '사용이 비활성화된 계정입니다.';
    case 'SESSION_EXPIRED':
      return '세션이 만료되었습니다. 다시 로그인해 주세요.';
    case 'NOT_PORTAL_ACCOUNT':
      return '포털 전용 계정이 아닙니다.';
    case 'PORTAL_FORBIDDEN':
      return '접근 권한이 없습니다.';
    case 'EMAIL_UNVERIFIED':
      return '이메일 인증이 완료되지 않았습니다.';
    case 'INVALID_INPUT':
      return '입력값이 올바르지 않습니다.';
    case 'INVALID_EMAIL':
      return '올바른 이메일 형식을 입력해 주세요.';
    case 'INVALID_PASSWORD':
      return '비밀번호는 1자 이상 128자 이하로 입력해 주세요.';
    case 'PAYLOAD_TOO_LARGE':
      return '요청 크기가 너무 큽니다.';
    case 'INVALID_DATE_RANGE':
      return '조회 기간이 올바르지 않습니다.';
    case 'INVALID_CURSOR':
      return '유효하지 않은 페이지 정보입니다.';
    case 'MAINTENANCE':
      return '시스템 점검 중입니다.';
    default:
      return '일시적인 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.';
  }
}
