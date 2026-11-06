import { AuthUser } from './types';
import { HttpError } from '../http/errors';

export function requireAal2(user: AuthUser): void {
  if (user?.payload?.aal !== 'aal2') {
    throw new HttpError(403, 'MFA_REQUIRED', '추가 인증이 필요합니다');
  }
}
