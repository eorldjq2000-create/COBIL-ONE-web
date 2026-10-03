import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import {
  ONBOARDING_STEPS,
  ONBOARDING_WINDOW_DAYS,
  isValidStepId,
  isStepVisible,
  computeOnboarding,
} from '@/lib/onboarding/steps';
import { runAllDetectors } from '@/lib/onboarding/detect';
import { toEpochMs } from '@/lib/subscription/trialRule';

export class OnboardingError extends Error {
  constructor(
    public readonly code: string,
    public readonly statusCode: number
  ) {
    super(code);
    this.name = 'OnboardingError';
  }
}

export async function GET(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.userData) {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: auth.status || 401 });
    }
    const { userData } = auth;
    const company_code = userData.company_code;
    const role = userData.role;

    if (!company_code) {
      return NextResponse.json({ error: 'INVALID_COMPANY' }, { status: 400 });
    }
    if (role !== 'master' && role !== 'admin') {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
    }

    const db = getAdminDb();
    const snap = await db.collection('Companies').doc(company_code).get();
    if (!snap.exists) {
      return NextResponse.json({ error: 'COMPANY_NOT_FOUND' }, { status: 404 });
    }
    const companyData = snap.data() || {};
    const nowMs = Date.now();
    const ob = companyData.onboarding || {};

    if (ob.dismissed_at) {
      return NextResponse.json({
        success: true,
        visible: false,
        reason: 'DISMISSED',
        remaining: null,
        dismissed: true,
        steps: [],
      });
    }

    const createdMs = toEpochMs(companyData.created_at ?? companyData['created' + 'At']);
    const windowMs = ONBOARDING_WINDOW_DAYS * 24 * 60 * 60 * 1000;
    if (!ob.reopened_at && (createdMs === null || createdMs + windowMs < nowMs)) {
      return NextResponse.json({
        success: true,
        visible: false,
        reason: 'OUT_OF_WINDOW',
        remaining: null,
        dismissed: false,
        steps: [],
      });
    }

    const visibleSteps = ONBOARDING_STEPS.filter((s) => isStepVisible(s, companyData, nowMs));
    if (visibleSteps.length === 0) {
      return NextResponse.json({
        success: true,
        visible: false,
        reason: 'SUBSCRIPTION_INACTIVE',
        remaining: null,
        dismissed: false,
        steps: [],
      });
    }

    const lang = req.nextUrl.searchParams.get('lang') || 'ko';
    const detected = await runAllDetectors(
      company_code,
      companyData,
      visibleSteps.map((s) => s.id),
      nowMs
    );
    const result = computeOnboarding(companyData, detected, lang, nowMs);

    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    console.error('[GET /api/companies/onboarding] Error:', err);
    return NextResponse.json({ error: 'SERVER_ERROR' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.userData) {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: auth.status || 401 });
    }
    const { userData, uid } = auth;
    const company_code = userData.company_code;
    const role = userData.role;

    if (!company_code) {
      return NextResponse.json({ error: 'INVALID_COMPANY' }, { status: 400 });
    }
    if (role !== 'master' && role !== 'admin') {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
    }

    let body: { action?: unknown; step?: unknown };
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'INVALID_ACTION' }, { status: 400 });
    }

    const { action, step } = body;
    const validActions = ['DONE', 'SKIP', 'UNSKIP', 'DISMISS', 'REOPEN'] as const;
    if (typeof action !== 'string' || !validActions.includes(action as (typeof validActions)[number])) {
      return NextResponse.json({ error: 'INVALID_ACTION' }, { status: 400 });
    }

    if (action === 'DONE' || action === 'SKIP' || action === 'UNSKIP') {
      if (!isValidStepId(step)) {
        return NextResponse.json({ error: 'INVALID_STEP' }, { status: 400 });
      }
      if (action === 'DONE' && step !== 'approval') {
        return NextResponse.json({ error: 'STEP_AUTO_DETECTED' }, { status: 400 });
      }
    }

    const db = getAdminDb();
    const companyRef = db.collection('Companies').doc(company_code);

    const txResult = await db.runTransaction(async (tx) => {
      const snap = await tx.get(companyRef);
      if (!snap.exists) {
        throw new OnboardingError('COMPANY_NOT_FOUND', 404);
      }
      const data = snap.data() || {};
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();

      if (step && isValidStepId(step)) {
        const stepDef = ONBOARDING_STEPS.find((s) => s.id === step);
        if (!stepDef || !isStepVisible(stepDef, data, nowMs)) {
          throw new OnboardingError('STEP_NOT_AVAILABLE', 409);
        }
      }

      const ob = { ...(data.onboarding || {}) };
      const stepDone = { ...(ob.step_done || {}) };
      const stepSkipped = { ...(ob.step_skipped || {}) };

      if (action === 'DONE' && step && isValidStepId(step)) {
        if (!stepDone[step]) stepDone[step] = nowIso;
        delete stepSkipped[step];
      } else if (action === 'SKIP' && step && isValidStepId(step)) {
        stepSkipped[step] = nowIso;
        delete stepDone[step];
      } else if (action === 'UNSKIP' && step && isValidStepId(step)) {
        delete stepSkipped[step];
      } else if (action === 'DISMISS') {
        ob.dismissed_at = nowIso;
      } else if (action === 'REOPEN') {
        ob.dismissed_at = null;
        ob.reopened_at = nowIso;
      }

      ob.step_done = stepDone;
      ob.step_skipped = stepSkipped;
      ob.updated_by = uid;
      ob.updated_at = nowIso;

      tx.update(companyRef, { onboarding: ob });
      return ob;
    });

    return NextResponse.json({ success: true, onboarding: txResult });
  } catch (err) {
    if (err instanceof OnboardingError) {
      return NextResponse.json({ error: err.code }, { status: err.statusCode });
    }
    console.error('[POST /api/companies/onboarding] Error:', err);
    return NextResponse.json({ error: 'SERVER_ERROR' }, { status: 500 });
  }
}
