import { verifyAdmin, createErrorResponse } from '../../../../../lib/auth/verifyAdmin';
import { requireSameOrigin } from '../../../../../server/operatorAuth';
import { completeTotp } from '../../../../../lib/auth/operatorProfile';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    requireSameOrigin(req);
    const session = await verifyAdmin(req, { mfaPending: true });
    return await completeTotp(req, session, 'ADMIN_MFA_ENROLL');
  } catch (error) { return createErrorResponse(error, 503); }
}
