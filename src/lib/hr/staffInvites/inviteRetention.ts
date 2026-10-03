// 개인정보 보호법 제21조: 만료 후 방치된 초대의 이름·이메일·연락처는 보유 목적이 끝났으므로 파기한다.
// 30일은 사장님 확인 전 기본값이다. 바꿀 때는 이 상수 한 곳만 고친다.
export const INVITE_PII_RETENTION_DAYS = 30;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface PurgeableInvite {
  status?: string;
  expires_at?: { toDate: () => Date } | null;
}

export function shouldPurgeInvite(invite: PurgeableInvite, now: Date): boolean {
  if (invite.status !== 'PENDING' || !invite.expires_at) return false;
  const expiresAt = invite.expires_at.toDate().getTime();
  return expiresAt + INVITE_PII_RETENTION_DAYS * MS_PER_DAY < now.getTime();
}
