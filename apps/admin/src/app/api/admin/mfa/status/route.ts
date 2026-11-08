import { NextResponse } from 'next/server';
import { verifyAdmin, createErrorResponse } from '../../../../../lib/auth/verifyAdmin';
import { getFactors, noStore } from '../../../../../lib/auth/operatorProfile';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const session = await verifyAdmin(req, { mfaPending: true });
    const factors = await getFactors(session);
    const verified = factors.filter((item) => item.status === 'verified');
    return NextResponse.json({
      outcome: session.aal === 'aal2' ? 'ok' : verified.length ? 'challenge' : 'enroll',
      enrolled: verified.length > 0, configured: true, grace: null, backupCodesLeft: null,
      aal: session.aal, verifiedAt: session.authTime ?? null, factors: verified.map((item) => ({ id: item.id })),
    }, { headers: noStore });
  } catch (error) { return createErrorResponse(error, 503); }
}
