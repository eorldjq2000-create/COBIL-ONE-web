import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { getAdminDb } from '@/lib/firebase-admin';
import { getRentalContract, listRentalHistory } from '@/services/rental/rentalQueryService';
import { updateRentalContract } from '@/services/rental/rentalWriteService';

const UpdateContractSchema = z.object({
  kind: z.enum(['RENTAL', 'LEASE']).default('RENTAL'),
  monthly_fee: z.number().int().nonnegative().optional(),
  deposit: z.number().int().nonnegative().optional(),
  billing_day: z.number().int().min(1).max(31).optional(),
  notes: z.string().optional(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.userData?.company_code) {
      return NextResponse.json({ error: auth.error || '인증이 필요합니다.' }, { status: auth.status || 401 });
    }

    const { id } = await params;
    const cc = auth.userData.company_code;
    const db = getAdminDb();
    const url = new URL(req.url);
    const kind = (url.searchParams.get('kind') as 'RENTAL' | 'LEASE') || 'RENTAL';

    const contract = await getRentalContract(db, cc, id, kind);
    if (!contract) {
      return NextResponse.json({ error: '계약을 찾을 수 없습니다.' }, { status: 404 });
    }

    const history = await listRentalHistory(db, cc, id, kind);
    return NextResponse.json({ success: true, contract, history });
  } catch (error: unknown) {
    return apiError(error);
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.userData?.company_code || !auth.uid) {
      return NextResponse.json({ error: auth.error || '인증이 필요합니다.' }, { status: auth.status || 401 });
    }

    const { id } = await params;
    const cc = auth.userData.company_code;
    const db = getAdminDb();
    const body = await req.json();
    const parsed = UpdateContractSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ error: '유효하지 않은 데이터입니다.' }, { status: 400 });
    }

    await updateRentalContract(
      db,
      cc,
      auth.uid,
      auth.userData,
      id,
      parsed.data.kind,
      parsed.data
    );

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    return apiError(error);
  }
}
