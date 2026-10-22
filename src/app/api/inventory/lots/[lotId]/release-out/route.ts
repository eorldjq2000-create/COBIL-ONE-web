import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { authorizeLotWork, readJsonBody, lotWorkError } from '../../_work';
import { releaseOut } from '@/services/inventory/lotReleaseOut';

export const dynamic = 'force-dynamic';

const ReleaseOutBodySchema = z.object({
  qty: z.number().int().min(1),
  purpose: z.enum(['DISPOSAL', 'SUPPLIER_RETURN', 'TEST']),
  reason: z.string().trim().min(1).max(200),
  idem_key: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/),
}).strict();

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ lotId: string }> | { lotId: string } }
) {
  try {
    const resolvedParams = await context.params;
    const lotId = resolvedParams?.lotId;
    if (!lotId || !/^[A-Za-z0-9_-]{1,64}$/.test(lotId)) {
      return NextResponse.json({ error: 'INVALID_LOT_ID', code: 'INVALID_LOT_ID' }, { status: 400 });
    }

    const authResult = await authorizeLotWork(req, 'W');
    if (authResult instanceof NextResponse) return authResult;

    const rawBody = await readJsonBody(req, 4096);
    const parsed = ReleaseOutBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'INVALID_REQUEST', code: 'INVALID_REQUEST', detail: parsed.error.issues },
        { status: 400 }
      );
    }

    const result = await releaseOut(authResult.db, authResult.actor, lotId, parsed.data);
    return NextResponse.json({ success: true, ...result });
  } catch (err: unknown) {
    return lotWorkError(err);
  }
}
