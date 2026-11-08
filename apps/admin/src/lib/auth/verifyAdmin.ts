import { NextResponse } from 'next/server';
import { authenticateOperator, OperatorError, type OperatorSession } from '../../server/operatorAuth';
export { logAuditEvent, SYSTEM_ACTOR } from '../../server/operatorAudit';
export type AdminSession = OperatorSession;

export function constantTimeCompare(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return result === 0;
}

export const verifyAdmin = authenticateOperator;

const publicCodes = new Set([
  'AUTH_MISSING', 'AUTH_INVALID', 'AUTH_FORBIDDEN', 'AUTH_MFA_REQUIRED', 'AUTH_UNAVAILABLE',
  'AUTH_FAILED', 'AUTH_VALIDATION_FAILED', 'INVALID_TOKEN', 'INVALID_REQUEST', 'INVALID_CODE',
  'RATE_LIMIT_EXCEEDED', 'STEP_UP_REQUIRED', 'RECOVERY_UNSUPPORTED', 'CONFIG_ERROR',
  'CRON_AUDIT_LOG_FAILED', 'CRON_JOB_FAILED', 'NOT_FOUND', 'CONFLICT', 'AUDIT_UNAVAILABLE',
  'COMPANY_NOT_FOUND', 'MFA_ALREADY_ENROLLED',
]);

export function createErrorResponse(error: unknown, status = 500) {
  let code = 'REQUEST_FAILED';
  let message = 'REQUEST_FAILED';
  if (error instanceof OperatorError) {
    status = error.status;
    code = error.code;
    message = error.message;
  } else if (typeof error === 'string') {
    const candidate = error.split(':', 1)[0];
    const known = publicCodes.has(candidate) ? candidate : undefined;
    if (known) message = code = known;
    if (known === 'AUTH_MFA_REQUIRED') { status = 403; code = 'MFA_REQUIRED'; }
    if (known === 'AUTH_MISSING' || known === 'AUTH_INVALID') status = 401;
    if (known === 'AUTH_FORBIDDEN') status = 403;
    if (known === 'AUTH_UNAVAILABLE') status = 503;
  }
  if (![400, 401, 403, 404, 409, 413, 422, 429, 500, 501, 503].includes(status)) status = 500;
  return NextResponse.json({ error: message, code, timestamp: new Date().toISOString() }, {
    status, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
  });
}
