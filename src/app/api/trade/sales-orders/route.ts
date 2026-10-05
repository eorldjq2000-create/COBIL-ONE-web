import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { SalesOrderPayloadSchema } from '@/validators/scm.schema';
import { SalesService, type UserRankContext } from '@/services/sales.service';
import { apiError } from '@/lib/apiErrorResponse';

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const company_code = auth.userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code not found in token' }, { status: 403 });
    }

    const callerRole = auth.userData.role as string | undefined;
    if (callerRole !== 'master' && callerRole !== 'admin') {
      const adminDb = getAdminDb();
      const hasPerm = await checkWritePermission(auth.uid, company_code, 'canWriteSales', adminDb);
      if (!hasPerm) {
        return NextResponse.json(
          { error: 'Forbidden: Insufficient permissions (canWriteSales required)' },
          { status: 403 }
        );
      }
    }

    const body = await req.json();
    const result = SalesOrderPayloadSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json({ error: 'Invalid payload', details: result.error.issues }, { status: 400 });
    }

    let creditOverride: { reason: string } | undefined = undefined;
    if (body.credit_override !== undefined) {
      if (
        !body.credit_override ||
        typeof body.credit_override !== 'object' ||
        typeof body.credit_override.reason !== 'string' ||
        body.credit_override.reason.trim().length < 1 ||
        body.credit_override.reason.length > 200
      ) {
        return NextResponse.json(
          { error: 'credit_override.reason must be between 1 and 200 characters' },
          { status: 400 }
        );
      }
      creditOverride = { reason: body.credit_override.reason.trim() };
    }

    const orderId = await SalesService.createOrder(
      company_code,
      result.data,
      auth.uid,
      auth.userData as UserRankContext,
      { credit_override: creditOverride }
    );

    return NextResponse.json({ success: true, orderId });
  } catch (error: unknown) {
    console.error('API /trade/sales-orders POST error:', error);
    const err = error as { code?: string; message?: string; detail?: unknown };
    if (err.code === 'CREDIT_LIMIT_EXCEEDED') {
      return NextResponse.json(
        {
          error: (error as Error).message,
          code: 'CREDIT_LIMIT_EXCEEDED',
          detail: err.detail,
        },
        { status: 409 }
      );
    }
    if (err.code === 'CREDIT_OVERRIDE_FORBIDDEN') {
      return NextResponse.json(
        {
          error: (error as Error).message,
          code: 'CREDIT_OVERRIDE_FORBIDDEN',
        },
        { status: 403 }
      );
    }
    if (err.code === 'PRICE_CHANGED') {
      const pErr = error as { message?: string; itemName?: string; latestPrice?: number; latestVersion?: number };
      return NextResponse.json(
        {
          error: (error as Error).message,
          code: 'PRICE_CHANGED',
          itemName: pErr.itemName,
          latestPrice: pErr.latestPrice,
          latestVersion: pErr.latestVersion,
        },
        { status: 409 }
      );
    }
    if (err.code === 'CLIENT_NOT_FOUND') {
      return NextResponse.json(
        { error: (error as Error).message, code: 'CLIENT_NOT_FOUND' },
        { status: 404 }
      );
    }
    if (err.code === 'AMOUNT_OVERFLOW' || err.code === 'INVALID_PRICE') {
      return NextResponse.json(
        { error: (error as Error).message, code: err.code },
        { status: 400 }
      );
    }
    if (typeof err.message === 'string' && err.message.includes('Idempotency collision')) {
      return NextResponse.json({ error: 'Duplicate request blocked' }, { status: 409 });
    }
    return apiError(error, '수주 등록 중 서버 오류가 발생했습니다.', 500);
  }
}
