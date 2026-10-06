import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyUser } from '@/lib/api-auth';
import { checkRateLimit } from '@/lib/rateLimit';
import { getClientIp } from '@/lib/http/clientIp';
import { apiError } from '@/lib/apiErrorResponse';
import { SCREEN_IDS, isValidScreenForKind } from '@/lib/audit/accessLogScope';
import { recordClientEvent } from '@/lib/audit/accessLog';

const accessBeaconSchema = z.object({
  kind: z.enum(['VIEW', 'DOWNLOAD']),
  screen: z.enum(SCREEN_IDS),
  ids: z.array(z.string().regex(/^[A-Za-z0-9_-]{1,128}$/)).max(50).default([]),
  count: z.number().int().min(0).max(1_000_000).optional(),
  q: z.string().max(200).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if (auth.status !== 200 || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'UNAUTHORIZED' }, { status: auth.status || 401 });
    }

    const rateLimit = await checkRateLimit(`access-beacon:${auth.uid}`, 120, 600);
    if (!rateLimit.success) {
      return NextResponse.json({ error: 'TOO_MANY_REQUESTS' }, { status: 429 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'INVALID_JSON_BODY' }, { status: 400 });
    }

    const parseResult = accessBeaconSchema.safeParse(body);
    if (!parseResult.success) {
      return NextResponse.json({ error: 'BAD_REQUEST', details: parseResult.error.format() }, { status: 400 });
    }

    const { kind, screen, ids, count, q } = parseResult.data;
    if (!isValidScreenForKind(kind, screen)) {
      return NextResponse.json({ error: 'SCREEN_KIND_MISMATCH' }, { status: 400 });
    }

    const ip = getClientIp(request);
    const userAgent = request.headers?.get ? request.headers.get('user-agent') || undefined : undefined;

    await recordClientEvent({
      company_code: auth.userData.company_code,
      uid: auth.uid,
      userData: auth.userData,
      kind,
      screen,
      ids,
      count,
      q,
      ip,
      userAgent,
    });

    return new NextResponse(null, { status: 204 });
  } catch (error: unknown) {
    return apiError(error);
  }
}
