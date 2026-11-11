import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authenticateOperator, OperatorError } from '../../../../../server/operatorAuth';
import { noStore } from '../../../../../lib/auth/operatorProfile';
import { createErrorResponse } from '../../../../../lib/auth/verifyAdmin';
import { requestRefund } from '../../../../../server/refunds';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const refundBodySchema = z
  .object({
    paymentId: z.string().uuid(),
    reason: z
      .string()
      .min(1)
      .max(200)
      .refine((val) => val.trim().length > 0, {
        message: 'reason must not be empty after trim',
      }),
  })
  .strict();

export async function POST(req: Request) {
  try {
    const session = await authenticateOperator(req);
    const rawBody = await req.json().catch(() => null);
    const parsed = refundBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new OperatorError(400, 'INVALID_REQUEST');
    }

    const { paymentId, reason } = parsed.data;
    const result = await requestRefund(session, paymentId, reason);

    return NextResponse.json(result.data, {
      status: result.status,
      headers: noStore,
    });
  } catch (error: any) {
    return createErrorResponse(
      error instanceof OperatorError ? error : new OperatorError(503, 'INTERNAL'),
      503
    );
  }
}
