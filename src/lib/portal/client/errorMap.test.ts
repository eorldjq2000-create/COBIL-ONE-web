import { describe, it, expect } from 'vitest';
import { getPortalErrorMessage } from './errorMap';

describe('portal errorMap', () => {
  it('매핑된 오류 코드에 대해 적절한 한국어 문구를 반환한다', () => {
    expect(getPortalErrorMessage('INVALID_CREDENTIALS')).toBe('이메일 또는 비밀번호가 올바르지 않습니다.');
    expect(getPortalErrorMessage('RATE_LIMITED')).toBe('요청 횟수를 초과했습니다. 잠시 후 다시 시도해 주세요.');
    expect(getPortalErrorMessage('ACCOUNT_LOCKED')).toBe('계정이 일시적으로 잠겼습니다. 나중에 다시 시도해 주세요.');
    expect(getPortalErrorMessage('LOCKED')).toBe('비밀번호 입력 시도 횟수를 초과하여 계정이 잠겼습니다.');
    expect(getPortalErrorMessage('COMPANY_INACTIVE')).toBe('사용이 중지된 계정입니다. 판매 회사 담당자에게 문의하세요.');
    expect(getPortalErrorMessage('CLIENT_INACTIVE')).toBe('거래처 정보가 비활성 상태입니다.');
    expect(getPortalErrorMessage('SAME_PASSWORD')).toBe('현재 비밀번호와 다른 새 비밀번호를 입력해 주세요.');
    expect(getPortalErrorMessage('SESSION_EXPIRED')).toBe('세션이 만료되었습니다. 다시 로그인해 주세요.');
    expect(getPortalErrorMessage('MAINTENANCE')).toBe('시스템 점검 중입니다.');
  });

  it('알 수 없는 코드나 빈 값에 대해 기본 안내 문구를 반환한다', () => {
    const defaultMsg = '일시적인 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.';
    expect(getPortalErrorMessage('UNKNOWN_CODE_XYZ')).toBe(defaultMsg);
    expect(getPortalErrorMessage(null)).toBe(defaultMsg);
    expect(getPortalErrorMessage(undefined)).toBe(defaultMsg);
    expect(getPortalErrorMessage('')).toBe(defaultMsg);
  });
});
