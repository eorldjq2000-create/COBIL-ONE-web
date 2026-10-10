import { NextRequest, NextResponse } from 'next/server';
import { authorizeLotWork, lotWorkError } from '../../../_work';
import { confirmAutoOut } from '@/services/inventory/lotAutoOut';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ movementId: string }> | { movementId: string } }
) {
  try {
    const params = await context.params;
    const movementId = params?.movementId ? params.movementId.trim() : '';
    if (!movementId || !/^[A-Za-z0-9_-]{1,64}$/.test(movementId)) {
      return NextResponse.json(
        { error: 'INVALID_MOVEMENT_ID', code: 'INVALID_MOVEMENT_ID' },
        { status: 400 }
      );
    }

    const authResult = await authorizeLotWork(req, 'W');
    if (authResult instanceof NextResponse) return authResult;

    const result = await confirmAutoOut(authResult.db, authResult.actor, movementId);
    return NextResponse.json({ success: true, ...result });
  } catch (err: unknown) {
    return lotWorkError(err);
  }
}
