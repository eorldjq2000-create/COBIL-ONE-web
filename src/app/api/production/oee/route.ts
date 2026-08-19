import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { calculateOEE } from '@/lib/production/oeeEngine';

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }

    const body = await req.json();
    const {
      plannedOperatingTimeMinutes,
      downtimeMinutes,
      idealCycleTimeSeconds,
      totalPiecesProduced,
      goodPiecesProduced,
    } = body;

    if (
      plannedOperatingTimeMinutes === undefined ||
      downtimeMinutes === undefined ||
      idealCycleTimeSeconds === undefined ||
      totalPiecesProduced === undefined ||
      goodPiecesProduced === undefined
    ) {
      return NextResponse.json(
        { error: '필수 입력 필드(plannedOperatingTimeMinutes, downtimeMinutes, idealCycleTimeSeconds, totalPiecesProduced, goodPiecesProduced)가 누락되었습니다.' },
        { status: 400 }
      );
    }

    const result = calculateOEE({
      plannedOperatingTimeMinutes: Number(plannedOperatingTimeMinutes),
      downtimeMinutes: Number(downtimeMinutes),
      idealCycleTimeSeconds: Number(idealCycleTimeSeconds),
      totalPiecesProduced: Number(totalPiecesProduced),
      goodPiecesProduced: Number(goodPiecesProduced),
    });

    return NextResponse.json({ success: true, data: result });
  } catch (error: any) {
    return apiError(error);
  }
}
