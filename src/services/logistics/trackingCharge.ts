import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { toKstDateTimeString, toKstYearMonth } from '@/lib/kst';
import { usageMonthId } from '@/lib/usage/usageFeatures';
import { usageMonthlyRef } from '@/services/usage/usageMonthly';
import { readUsageState, writeReserveUsage, refundUsage, type UsageCtx } from '@/services/usage/meteredUsage';
import { checkParcelRequestLimit } from '@/lib/logistics/parcelRateLimit';
import { mergeTrackingInTx, type TrackingMergeResultItem } from './trackingMerge';
import { type FairUse, fairUseOf, chargeView } from './trackingChargeView';

export function makeTrackingUnitKey(cc: string, shipmentId: string, nowMs: number): string {
  const kstMinute = toKstDateTimeString(new Date(nowMs)).slice(0, 16);
  const raw = `${cc}|${shipmentId}|${kstMinute}`;
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 32);
}

export interface PlanTrackingChargeParams {
  cc: string;
  uid: string;
  shipmentId: string;
  newlyTracked: number;
  nowMs: number;
}

export interface TrackingChargeResult {
  charged: boolean;
  isReplay: boolean;
  mode: 'FREE' | 'REPLAY' | 'COIN';
  unitKey: string;
  coins: number;
  ledgerId?: string | null;
  fairUse: FairUse;
}

export async function planTrackingCharge(
  tx: any,
  db: any,
  params: PlanTrackingChargeParams
): Promise<TrackingChargeResult> {
  const { cc, uid, shipmentId, newlyTracked, nowMs } = params;
  const monthId = usageMonthId(new Date(nowMs));
  const monthRef = usageMonthlyRef(db, cc, monthId);
  const monthSnap = await tx.get(monthRef);
  const monthData = monthSnap?.exists ? monthSnap.data() : null;
  const basis = (monthData?.parcel_tracking?.count ?? 0) + newlyTracked;

  const unitKey = makeTrackingUnitKey(cc, shipmentId, nowMs);
  const ctx: UsageCtx = {
    cc,
    uid,
    feature: 'parcel_tracking_manual',
    unitKey,
    units: 1,
    basis,
    now: new Date(nowMs),
  };

  const state = await readUsageState(tx, db, ctx);
  if (state.isReplay) {
    return { charged: false, isReplay: true, mode: 'REPLAY', unitKey, coins: 0, fairUse: { count: basis, limit: null } };
  }

  if (state.plan.mode === 'COIN') {
    const balance = state.tokenState?.balance ?? 0;
    if (balance < state.plan.coins) {
      throw Object.assign(new Error('코인이 부족합니다.'), {
        status: 402,
        code: 'INSUFFICIENT_COINS',
        requiredCoins: state.plan.coins,
        balance,
      });
    }
    const res = writeReserveUsage(tx, db, state, ctx);
    return {
      charged: true,
      isReplay: false,
      mode: 'COIN',
      unitKey,
      coins: state.plan.coins,
      ledgerId: res.ledgerId,
      fairUse: fairUseOf(basis, state.plan),
    };
  }

  return { charged: false, isReplay: false, mode: 'FREE', unitKey, coins: 0, fairUse: fairUseOf(basis, state.plan) };
}

export async function refundTrackingCharge(
  db: any,
  params: { cc: string; unitKey: string }
): Promise<{ refunded: boolean; coins: number }> {
  return refundUsage(db, {
    cc: params.cc,
    feature: 'parcel_tracking_manual',
    unitKey: params.unitKey,
  });
}

export async function executeTrackingRefresh(
  db: any,
  params: {
    cc: string;
    uid: string;
    shipmentId: string;
    existingWaybills: any[];
    shipData: Record<string, any>;
    adapter: any;
    nowMs: number;
  }
): Promise<NextResponse> {
  const { cc, uid, shipmentId, existingWaybills, shipData, adapter, nowMs } = params;

  const limitRes = await checkParcelRequestLimit('tracking_refresh', { cc, uid }, nowMs);
  if (!limitRes.ok) {
    return NextResponse.json(
      { error: '요청 한도를 초과했습니다.', code: limitRes.code },
      { status: 429, headers: { 'Retry-After': String(limitRes.retryAfterSec) } }
    );
  }

  const currentMonthKst = toKstYearMonth(new Date(nowMs));
  const newlyTracked = existingWaybills.filter((wb) => wb.tracked_month !== currentMonthKst).length;
  let chargeRes: TrackingChargeResult;
  try {
    chargeRes = await db.runTransaction((tx: any) =>
      planTrackingCharge(tx, db, { cc, uid, shipmentId, newlyTracked, nowMs })
    );
  } catch (err: unknown) {
    const e = err as { status?: number; code?: string };
    if (e?.status === 402 || e?.code === 'INSUFFICIENT_COINS') {
      return NextResponse.json({ error: '코인이 부족합니다.', code: 'INSUFFICIENT_COINS' }, { status: 402 });
    }
    throw err;
  }

  if (chargeRes.isReplay) {
    return NextResponse.json(
      {
        success: true,
        mode: shipData.tracking_source || 'api',
        tracking_status: shipData.tracking_status || 'NONE',
        waybills: existingWaybills,
        ...chargeView(chargeRes, false),
      },
      { status: 200 }
    );
  }

  const trackResults: TrackingMergeResultItem[] = [];
  for (const wb of existingWaybills) {
    const trackRes = await adapter.track(wb);
    trackResults.push({
      tracking_number: wb.tracking_number,
      status: trackRes.status,
      status_text: trackRes.status_text,
      checked_at: nowMs,
    });
  }

  const mergeRes = await db.runTransaction((tx: any) =>
    mergeTrackingInTx(tx, db, { cc, shipmentId, results: trackResults, nowMs })
  );

  if (mergeRes.notFound) {
    if (chargeRes.charged) {
      await refundTrackingCharge(db, { cc, unitKey: chargeRes.unitKey });
    }
    return NextResponse.json(
      { error: '출하 문서를 찾을 수 없습니다.', code: 'SHIPMENT_NOT_FOUND' },
      { status: 404 }
    );
  }

  let refundedAll = false;
  if (chargeRes.charged && trackResults.every((r) => r.status === 'UNKNOWN')) {
    const refundRes = await refundTrackingCharge(db, { cc, unitKey: chargeRes.unitKey });
    refundedAll = refundRes.refunded;
  }

  return NextResponse.json(
    {
      success: true,
      mode: 'api',
      tracking_status: mergeRes.tracking_status,
      tracking_checked_at: new Date(nowMs),
      waybills: mergeRes.waybills,
      ...chargeView(chargeRes, refundedAll),
    },
    { status: 200 }
  );
}
