import { withCronRun } from '@/lib/cron/withCronRun';
import { apiError } from '@/lib/apiErrorResponse';
import { NextResponse } from 'next/server';
import { isAuthorizedCron } from '@/lib/cronAuth';
import { getAdminDb } from '@/lib/firebase-admin';
import { toKstDateString } from '@/lib/kst';
import { GET as sweepOcrJobs } from '../sweep-ocr-jobs/route';
import { GET as tokenLots } from '../token-lots/route';
import { GET as outboxRelay } from '../outbox-relay/route';
import { GET as companyPurge } from '../company-purge/route';
import { GET as accessLogSeal } from '../access-log-seal/route';
import { GET as lotReconcileScan } from '../lot-reconcile-scan/route';
import { GET as ediSweep } from '../edi-sweep/route';
import { GET as tradeSweep } from '../trade-sweep/route';
import { relayPendingOutbox } from '@/lib/audit/accessOutbox';
import { billingDaily } from '@/services/billing/billingDaily';
import { runWebhookMaintenance } from '@/lib/webhooks/webhookMaintenance';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function dispatchCron(request: Request) {
  // Cron 비밀키 검증
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const results: Record<string, number> = {};

    // -1. 접속기록 outbox 전달 (일일 봉인 전 수행)
    try {
      const db = getAdminDb();
      if (db) {
        const companies = await db.collection('Companies').get();
        const ids = (companies?.docs || [])
          .filter((d: any) => d.data()?.status !== 'PURGED')
          .map((d: any) => d.id)
          .sort();
        for (const cc of ids) {
          await relayPendingOutbox(db, cc);
        }
      }
    } catch (err) {
      console.warn('[minutely-dispatcher] Failed to run relayPendingOutbox:', err);
    }

    // 0. 접속기록 일일 봉인 (고시 제8조③) — 앞 작업 실패에 묻히지 않도록 맨 앞
    try {
      const sealRes = await accessLogSeal(request as any);
      results.accessLogSeal = sealRes.status;
    } catch (err) {
      console.warn('[minutely-dispatcher] Failed to run accessLogSeal:', err);
    }

    // 1. OCR 찌꺼기 청소
    try {
      const ocrRes = await sweepOcrJobs(request);
      results.sweepOcrJobs = ocrRes.status;
    } catch (err) {
      console.warn('[minutely-dispatcher] Failed to run sweepOcrJobs:', err);
      results.sweepOcrJobs = 500;
    }

    // 2. 오프라인 큐 트랜잭션 릴레이 (Phase 8)
    try {
      const outboxRes = await outboxRelay(request as any);
      results.outboxRelay = outboxRes.status;
    } catch (err) {
      console.warn('[minutely-dispatcher] Failed to run outboxRelay:', err);
      results.outboxRelay = 500;
    }

    // 3. 탈퇴 90일 파기 (PURGE90)
    try {
      const purgeRes = await companyPurge(request as any);
      results.companyPurge = purgeRes.status;
    } catch (err) {
      console.warn('[minutely-dispatcher] Failed to run companyPurge:', err);
    }

    // 3. 토큰 만료/알림/발행잔액 (KST 09:00 이후 + 오늘 미실행 시 호출)
    const kstDate = new Date(Date.now() + 9 * 60 * 60 * 1000);
    const kstHour = kstDate.getUTCHours();
    if (kstHour >= 9) {
      const todayKst = toKstDateString(new Date());
      let shouldRun = false;
      try {
        const db = getAdminDb();
        const liabilitySnap = await db.collection('AdminMetrics').doc('token_liability').get();
        const runDate = liabilitySnap.data()?.run_date;
        if (runDate !== todayKst) {
          shouldRun = true;
        }
      } catch (err) {
        console.warn('[minutely-dispatcher] Failed to read token_liability run_date:', err);
      }
      if (shouldRun) {
        const tokenLotsRes = await tokenLots(request);
        results.tokenLots = tokenLotsRes.status;
      }
    }

    // 4. 자동결제 갱신 일일 크론 (C5: KST 09:00 이후 + 오늘 미실행 시 호출)
    if (kstHour >= 9) {
      const todayKst = toKstDateString(new Date());
      let shouldRunBilling = false;
      const db = getAdminDb();
      try {
        const billingSnap = await db.collection('AdminMetrics').doc('billing_daily').get();
        if (billingSnap.data()?.run_date !== todayKst) {
          shouldRunBilling = true;
        }
      } catch (err) {
        console.warn('[minutely-dispatcher] Failed to read billing_daily run_date:', err);
      }
      if (shouldRunBilling) {
        try {
          const billingRes = await billingDaily(db);
          results.billingDaily = billingRes.success ? 200 : 500;
          await db.collection('AdminMetrics').doc('billing_daily').set({
            run_date: todayKst,
            updated_at: new Date(),
          }, { merge: true });
        } catch (err) {
          console.warn('[minutely-dispatcher] Failed to run billingDaily:', err);
          results.billingDaily = 500;
        }
      }

      // L0c: LOT 카운터 불일치 점검 (하루 1회)
      try {
        const lotSnap = await db.collection('AdminMetrics').doc('lot_reconcile_scan').get();
        if (lotSnap.data()?.run_date !== todayKst) {
          const lotRes = await lotReconcileScan(request as any);
          results.lotReconcileScan = lotRes.status;
          await db.collection('AdminMetrics').doc('lot_reconcile_scan').set({
            run_date: todayKst,
            updated_at: new Date(),
          }, { merge: true });
        }
      } catch (err) {
        console.warn('[minutely-dispatcher] Failed to run lotReconcileScan:', err);
      }
    }

    // 5. 웹훅 유지관리 (C-W2b)
    try {
      const db = getAdminDb();
      const webhookSummary = await runWebhookMaintenance(db);
      console.log('[minutely-dispatcher] webhookMaintenance summary:', webhookSummary);
      results.webhookMaintenance = 200;
    } catch (err) {
      console.warn('[minutely-dispatcher] Failed to run webhookMaintenance:', err);
      results.webhookMaintenance = 500;
    }

    // 6. 거래처 EDI 정리(멈춘 전송·만료 원문)
    try {
      const r = await ediSweep(request as any);
      results.ediSweep = r.status;
    } catch {
      console.warn('[minutely-dispatcher] Failed to run ediSweep');
      results.ediSweep = 500;
    }

    // 7. 무역 서류 정리(멈춘 추출 환불·만료 멱등 문서)
    try {
      const r = await tradeSweep(request as any);
      results.tradeSweep = r.status;
    } catch {
      console.warn('[minutely-dispatcher] Failed to run tradeSweep');
      results.tradeSweep = 500;
    }

    return NextResponse.json({ success: true, results });
  } catch (error: any) {
    return apiError(error);
  }
}

export async function GET(request: Request) {
  return dispatchCron(request);
}

export async function POST(request: Request) {
  return dispatchCron(request);
}
