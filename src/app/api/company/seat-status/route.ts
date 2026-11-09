import { NextRequest, NextResponse } from 'next/server';
import { resolveAuth } from './resolveAuth';
import { getAdminDb } from '@/lib/firebase-admin';
import { loadSeatState } from '@/lib/billing/seatPolicy.server';
import { MODULE_IDS, getEffectiveAccess } from '@/lib/billing/seatPolicy';

export async function GET(req: NextRequest) {
  try {
    const auth = await resolveAuth(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const company_code = auth.userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: '소속 회사가 없습니다.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const seatState = await loadSeatState(adminDb, company_code);

    if (!seatState.companyData) {
      return NextResponse.json({ error: '회사를 찾을 수 없습니다.' }, { status: 404 });
    }

    const modulesData: Record<string, Record<string, unknown>> = {};
    for (const m of MODULE_IDS) {
      const modInfo = seatState.table.modules[m];
      const tally = seatState.tally[m] || { assigned: 0, pending: 0, used: 0 };
      const remaining = Math.max(0, modInfo.capacity - tally.used);

      modulesData[m] = {
        included: modInfo.included,
        extra: modInfo.extra,
        bonus: modInfo.bonus,
        capacity: modInfo.capacity,
        limit: modInfo.capacity,
        assigned: tally.assigned,
        pending: tally.pending,
        used: tally.used,
        remaining,
        unitPrice: modInfo.unitPrice,
        canBuy: modInfo.canBuy,
      };
    }

    const myEffectiveAccess = getEffectiveAccess(
      auth.userData,
      seatState.companyData,
      seatState.seatModules
    );

    return NextResponse.json(
      {
        state: seatState.table.state,
        joinCap: seatState.table.joinCap,
        headcount: seatState.headcount,
        assignmentStarted: Boolean(seatState.companyData.seat_assignment_started_at),
        modules: modulesData,
        me: {
          moduleAccess: myEffectiveAccess,
          usesSeat: myEffectiveAccess.length > 0,
        },
      },
      { headers: { 'Cache-Control': 'no-store, private' } }
    );
  } catch (error: unknown) {
    console.error('seat-status error:', error);
    return NextResponse.json({ error: '좌석 현황을 불러오지 못했습니다.' }, { status: 500 });
  }
}
