import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authenticateOperator, OperatorError } from '../../../../../server/operatorAuth';
import { noStore } from '../../../../../lib/auth/operatorProfile';
import { createErrorResponse } from '../../../../../lib/auth/verifyAdmin';
import { getPlatformSettings, setPlatformSetting } from '../../../../../server/platformSettings';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const putBodySchema = z
  .object({
    key: z.enum(['token_cost.ai_execute', 'token_cost.ocr_business_card']),
    value: z.number().int().min(1).max(1000),
  })
  .strict();

export async function GET(req: Request) {
  try {
    const session = await authenticateOperator(req);
    const result = await getPlatformSettings(session);
    return NextResponse.json(result, { status: 200, headers: noStore });
  } catch (error: any) {
    return createErrorResponse(
      error instanceof OperatorError ? error : new OperatorError(503, 'INTERNAL'),
      503
    );
  }
}

export async function PUT(req: Request) {
  try {
    const session = await authenticateOperator(req);
    const rawBody = await req.json().catch(() => null);
    const parsed = putBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new OperatorError(400, 'INVALID_REQUEST');
    }

    const { key, value } = parsed.data;
    const result = await setPlatformSetting(session, key, value);
    return NextResponse.json(result, { status: 200, headers: noStore });
  } catch (error: any) {
    return createErrorResponse(
      error instanceof OperatorError ? error : new OperatorError(503, 'INTERNAL'),
      503
    );
  }
}
