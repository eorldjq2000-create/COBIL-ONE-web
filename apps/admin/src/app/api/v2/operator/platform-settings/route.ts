import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authenticateOperator, OperatorError } from '../../../../../server/operatorAuth';
import { noStore } from '../../../../../lib/auth/operatorProfile';
import { createErrorResponse } from '../../../../../lib/auth/verifyAdmin';
import {
  getPlatformSettings,
  setPlatformSetting,
  PLATFORM_SETTING_DEFAULTS,
  PLATFORM_SETTING_RANGES,
  PLATFORM_FLAG_DEFAULTS,
} from '../../../../../server/platformSettings';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const putBodySchema = z.union([
  z
    .object({
      key: z.enum(Object.keys(PLATFORM_SETTING_DEFAULTS) as [string, ...string[]]),
      value: z.number().int(),
    })
    .strict(),
  z
    .object({
      key: z.enum(Object.keys(PLATFORM_FLAG_DEFAULTS) as [string, ...string[]]),
      value: z.boolean(),
    })
    .strict(),
]);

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
    if (typeof value === 'number') {
      const r = PLATFORM_SETTING_RANGES[key];
      if (!r || value < r.min || value > r.max) {
        throw new OperatorError(400, 'INVALID_REQUEST');
      }
    }

    const result = await setPlatformSetting(session, key, value);
    return NextResponse.json(result, { status: 200, headers: noStore });
  } catch (error: any) {
    return createErrorResponse(
      error instanceof OperatorError ? error : new OperatorError(503, 'INTERNAL'),
      503
    );
  }
}
