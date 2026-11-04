import { verifyAdmin, createErrorResponse, AdminSession } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';
import { isStepUpFresh } from '@/lib/auth/stepUp';

export async function authorizePopbill(
  req: Request,
  opts: { superAdmin: boolean; rateKey?: string }
): Promise<{ session: AdminSession } | { res: Response }> {
  let session: AdminSession;
  try {
    session = await verifyAdmin(req);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.startsWith('AUTH_') || message.includes('ADMIN_MFA_NOT_CONFIGURED')) {
      if (message.includes('ADMIN_MFA_NOT_CONFIGURED')) {
        return { res: createErrorResponse(message, 503) };
      }
      if (message.includes('AUTH_FORBIDDEN')) {
        return { res: createErrorResponse(message, 403) };
      }
      return { res: createErrorResponse(message, 401) };
    }
    return { res: createErrorResponse('AUTH_VALIDATION_FAILED', 401) };
  }

  if (opts.superAdmin && !session.superAdmin) {
    return {
      res: createErrorResponse(
        'AUTH_FORBIDDEN: Super admin privileges required for popbill configuration.',
        403
      ),
    };
  }

  if (opts.rateKey) {
    const rateLimitKey = 'admin_popbill_' + opts.rateKey + '_' + session.uid;
    const rateCheck = await checkRateLimit(rateLimitKey, 20, 3600);
    if (!rateCheck.success) {
      return {
        res: createErrorResponse('RATE_LIMIT_EXCEEDED: Too many requests.', 429),
      };
    }
  }

  return { session };
}

export function requireStepUp(
  session: Pick<AdminSession, 'authTime' | 'mfa'>,
  nowMs: number
): Response | null {
  if (!isStepUpFresh(session, nowMs)) {
    return createErrorResponse(
      'STEP_UP_REQUIRED: Recent re-authentication with two-factor verification is required.',
      403
    );
  }
  return null;
}
