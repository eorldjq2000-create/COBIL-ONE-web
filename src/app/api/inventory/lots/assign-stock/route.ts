import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { authorizeLotWork, readJsonBody, lotWorkError } from '../_work';
import { assignStock } from '@/services/inventory/lotAssign';

export const dynamic = 'force-dynamic';

const AssignStockLineSchema = z.object({
  lot_number: z.string().optional(),
  qty: z.number().int().positive(),
  expiration_date: z.string().optional(),
  mfg_date: z.string().optional(),
}).strict();

const AssignStockSchema = z.object({
  warehouse_id: z.string().min(1),
  item_id: z.string().min(1),
  lots: z.array(AssignStockLineSchema).min(1).max(20),
  idem_key: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/),
  source: z.enum(['SHIP_DIALOG', 'STOCK_SCREEN']).optional(),
}).strict();

export async function POST(req: NextRequest) {
  try {
    const authResult = await authorizeLotWork(req, 'W');
    if (authResult instanceof NextResponse) return authResult;

    const rawBody = await readJsonBody(req, 8192);
    const parsed = AssignStockSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'INVALID_REQUEST', code: 'INVALID_REQUEST', detail: parsed.error.issues },
        { status: 400 }
      );
    }

    const result = await assignStock(authResult.db, authResult.actor, parsed.data);
    return NextResponse.json({ success: true, ...result });
  } catch (err: unknown) {
    return lotWorkError(err);
  }
}
