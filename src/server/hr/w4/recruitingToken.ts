import { z } from 'zod';
import type { RouteContext } from '@/server/http/types';
import { HttpError } from '@/server/http/errors';
import { dependencyUnavailable } from './schema';

export const recruitingToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export type RecruitingAction = 'read' | 'upload-intent' | 'submit';

export async function requireRecruitingPrincipal(ctx: RouteContext, _action: RecruitingAction): Promise<never> {
  if (!recruitingToken.safeParse(ctx.params.token).success) {
    throw new HttpError(404, 'RECRUITING_LINK_INVALID', 'Recruiting link is unavailable');
  }
  // C owns token lookup, expiry/revocation, posting binding, consent and restricted RLS.
  // An ordinary member or a service-role session cannot stand in for that principal.
  dependencyUnavailable('RECRUITING_PUBLIC_PRINCIPAL');
}
