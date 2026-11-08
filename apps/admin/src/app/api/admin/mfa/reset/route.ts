import { verifyAdmin, createErrorResponse } from '../../../../../lib/auth/verifyAdmin';
import { OperatorError, requireSameOrigin } from '../../../../../server/operatorAuth';

export const runtime = 'nodejs';
export async function POST(req: Request) {
  try {
    requireSameOrigin(req);
    await verifyAdmin(req);
    throw new OperatorError(501, 'RECOVERY_UNSUPPORTED');
  } catch (error) { return createErrorResponse(error, 503); }
}
