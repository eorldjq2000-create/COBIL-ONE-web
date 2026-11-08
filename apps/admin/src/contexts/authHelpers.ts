import type { AppUser } from './authTypes';
import type { OperatorProfile, OperatorCompany } from '../lib/auth/operatorClient';

// 관리자 앱에는 LanguageContext가 없다. 인증 전용 사전도 owns 안에서 관리한다.
const en: Record<string, string> = {
  '로그인': 'Sign in', '로그아웃': 'Sign out', '이메일': 'Email', '비밀번호': 'Password',
  '로그인 중…': 'Signing in…', '인증 상태를 확인 중입니다…': 'Checking authentication…',
  '인증 상태 확인 실패': 'Authentication unavailable', '다시 시도': 'Retry', '취소': 'Cancel',
  '접근할 수 없습니다. 다시 로그인하거나 담당자에게 문의해 주세요.': 'Access unavailable. Sign in again or contact support.',
  '로그인에 실패했습니다. 계정 정보와 연결 상태를 확인해 주세요.': 'Sign in failed. Check your credentials and connection.',
  '2차 인증 코드': 'Authenticator code', '인증하기': 'Verify code', '인증 중…': 'Verifying…',
  '인증에 실패했습니다. 코드를 확인하고 다시 시도해 주세요.': 'Verification failed. Check the code and try again.',
  '6자리 숫자를 입력해 주세요.': 'Enter six digits.', '인증기 등록': 'Set up authenticator',
  '인증기 앱으로 QR 코드를 스캔해 주세요.': 'Scan the QR code with your authenticator.',
  '인증기 등록 QR 코드': 'Authenticator setup QR code', '준비 중…': 'Preparing…',
  '기기 분실 복구는 준비 중입니다. 담당자에게 문의해 주세요.': 'Device recovery is pending. Contact support.',
  '회사 UUID': 'Company UUID', '회사 선택': 'Select company', '회사 다시 선택': 'Change company',
  '회사를 확인할 수 없습니다. UUID와 연결 상태를 확인해 주세요.': 'Company unavailable. Check the UUID and connection.',
  '보안 확인': 'Security verification', '다음': 'Next', '확인': 'Confirm', '확인 중...': 'Checking…', '인증 중...': 'Verifying…',
  '5분 안에 비밀번호와 2차 인증 코드를 다시 확인해야 합니다.': 'Confirm your password and authenticator code within five minutes.',
};
export function t(key: string) {
  return typeof document !== 'undefined' && document.documentElement.lang.startsWith('en') ? en[key] || key : key;
}

export function buildAppUser(profile: OperatorProfile, company: OperatorCompany | null): AppUser {
  return {
    uid: profile.authUserId, email: null, role: 'admin', user_name: profile.displayName,
    company_code: company?.code ?? null, company_name: company?.name ?? null,
  };
}
