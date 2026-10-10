import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { authorizeLotWork, readJsonBody, lotWorkError } from '../../../_work';
import { assignUnassigned } from '@/services/inventory/lotUnassignedAssign';

export const dynamic = 'force-dynamic';

const AssignBodySchema = z
  .object({
    picks: z
      .array(
        z
          .object({
            lot_id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
            qty: z.number().int().min(1),
          })
          .strict()
      )
      .min(1)
      .max(20),
    override_reason: z.string().trim().min(1).max(200).optional(),
    idem_key: z.string().min(1).max(64),
  })
  .strict();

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

    const rawBody = await readJsonBody(req, 8192);
    const parsed = AssignBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'INVALID_REQUEST', code: 'INVALID_REQUEST', detail: parsed.error.issues },
        { status: 400 }
      );
    }

    const result = await assignUnassigned(
      authResult.db,
      authResult.actor,
      movementId,
      parsed.data
    );

    return NextResponse.json({ success: true, ...result });
  } catch (err: unknown) {
    return lotWorkError(err);
  }
}
