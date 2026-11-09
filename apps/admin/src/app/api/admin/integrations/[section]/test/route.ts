import { NextResponse } from 'next/server';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { runProviderTest } from '@/lib/integrations/healthService';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  req: Request,
  context: { params: Promise<{ section: string }> }
): Promise<Response>;
export async function POST(
  req: Request,
  context: { params: any }
): Promise<Response>;
export async function POST(
  req: Request,
  { params }: { params: any }
): Promise<Response> {
  try {
    const session = await verifyAdmin(req);
    if (!session) {
      return createErrorResponse('AUTH_UNAUTHORIZED', 401);
    }

    const resolved = await params;
    const provider = resolved.section || resolved.provider;
    if (!provider || typeof provider !== 'string') {
      return createErrorResponse('INVALID_PARAM: Provider is required.', 400);
    }

    const testResult = await runProviderTest(provider);

    await logAuditEvent('INTEGRATION_HEALTH_TEST', session, {
      provider,
      ok: testResult.ok,
      code: testResult.code,
      ms: testResult.ms,
    });

    const status = testResult.code === 'RATE_LIMIT_EXCEEDED' ? 429 : 200;
    return NextResponse.json(testResult, { status });
  } catch {
    return createErrorResponse('INTEGRATION_TEST_FAILED', 500);
  }
}
