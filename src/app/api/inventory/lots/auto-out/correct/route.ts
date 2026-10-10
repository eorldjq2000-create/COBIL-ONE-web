import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { authorizeLotWork, readJsonBody, lotWorkError } from '../../_work';
import { correctAutoOut } from '@/services/inventory/lotAutoOut';

export const dynamic = 'force-dynamic';

const CorrectBodySchema = z
  .object({
    from_lot: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
    to_lot: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
    qty: z.number().int().min(1),
    resolves_id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
    reason: z.string().trim().min(1).max(200),
    idem_key: z.string().min(1).max(64),
  })
  .strict();

export async function POST(req: NextRequest) {
  try {
    const authResult = await authorizeLotWork(req, 'W');
    if (authResult instanceof NextResponse) return authResult;

    const rawBody = await readJsonBody(req, 8192);
    const parsed = CorrectBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'INVALID_REQUEST', code: 'INVALID_REQUEST', detail: parsed.error.issues },
        { status: 400 }
      );
    }

    const result = await correctAutoOut(authResult.db, authResult.actor, parsed.data);
    return NextResponse.json({ success: true, ...result });
  } catch (err: unknown) {
    return lotWorkError(err);
  }
}
