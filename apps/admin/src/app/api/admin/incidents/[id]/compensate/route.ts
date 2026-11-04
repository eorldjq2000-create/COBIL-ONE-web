import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { FieldValue } from 'firebase-admin/firestore';
import { kstEndOfDayAfter, formatKstDate, toKstDate } from '@/lib/kst';
import { DEFAULT_BILLING_POLICY, clampBillingPolicy } from '@/lib/billing/billingPolicy';
import { calculateCompensationDays } from '@/lib/billing/slaCompensation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const PAGE_SIZE = 100;

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  let adminSession;
  try {
    adminSession = await verifyAdmin(request);
  } catch (err: any) {
    const msg = err.message || 'AUTH_FAILED';
    const status = msg.includes('AUTH_FORBIDDEN') ? 403 : msg.includes('AUTH') ? 401 : 500;
    return createErrorResponse(msg, status);
  }

  const { id: incidentId } = await params;
  if (!incidentId) {
    return createErrorResponse('INVALID_REQUEST: Incident ID is required.', 400);
  }

  try {
    const incidentRef = adminDb.collection('Incidents').doc(incidentId);
    const incidentDoc = await incidentRef.get();
    if (!incidentDoc.exists) {
      return createErrorResponse('NOT_FOUND: Incident not found.', 404);
    }

    const incident = incidentDoc.data()!;
    if (incident.exempt_reason) {
      return createErrorResponse('EXEMPT: Incident has an exempt reason. No compensation days.', 400);
    }

    const policyDoc = await adminDb.collection('SystemConfig').doc('BillingPolicy').get();
    const policy = policyDoc.exists ? clampBillingPolicy(policyDoc.data()) : DEFAULT_BILLING_POLICY;

    const compensationDays = calculateCompensationDays(
      incident.duration_hours ?? 0,
      policy.sla_tiers,
      incident.exempt_reason ?? null
    );
    if (compensationDays === 0) {
      return createErrorResponse('NO_COMPENSATION: Incident duration does not qualify for compensation.', 400);
    }

    const incidentStartedAt = toKstDate(incident.started_at);
    const body = await request.json().catch(() => ({}));
    const cursorAfter: string | null = body?.cursor ?? null;

    let companiesQuery = adminDb
      .collection('Companies')
      .where('subscriptionStatus', '==', 'ACTIVE')
      .orderBy('__name__')
      .limit(PAGE_SIZE);

    if (cursorAfter) {
      const cursorDoc = await adminDb.collection('Companies').doc(cursorAfter).get();
      if (cursorDoc.exists) companiesQuery = companiesQuery.startAfter(cursorDoc);
    }

    const companiesSnap = await companiesQuery.get();
    const companies = companiesSnap.docs;

    let compensated = 0;
    let skipped = 0;
    let lastProcessedCc: string | null = null;

    for (const companyDoc of companies) {
      const cc = companyDoc.id;
      lastProcessedCc = cc;
      const companyData = companyDoc.data();

      const endDate = toKstDate(companyData?.subscription_end_date);
      if (!endDate || (incidentStartedAt && endDate <= incidentStartedAt)) {
        skipped++;
        continue;
      }

      const compensationRef = adminDb
        .collection('Incidents')
        .doc(incidentId)
        .collection('Compensations')
        .doc(cc);

      const done = await adminDb.runTransaction(async (tx) => {
        // 1. All GETs first (strictTx requirement)
        const existingComp = await tx.get(compensationRef);
        if (existingComp.exists) return false;

        const companyRef = adminDb.collection('Companies').doc(cc);
        const companySnap = await tx.get(companyRef);
        if (!companySnap.exists) return false;

        const company = companySnap.data()!;
        if (company.subscriptionStatus !== 'ACTIVE') return false;

        const currentEnd = toKstDate(company.subscription_end_date);
        if (!currentEnd) return false;

        const usersSnap = await tx.get(
          adminDb.collection('Users').where('company_code', '==', cc).where('role', '==', 'master').limit(1) as any
        );

        // 2. Calculations
        const newEnd = kstEndOfDayAfter(currentEnd, { days: compensationDays });
        const isAutoPay = company?.billing?.auto_pay === true;
        const leadDays = policy.renewal_lead_days;

        const companyUpdate: Record<string, any> = {
          subscription_end_date: newEnd,
        };

        if (isAutoPay) {
          const nextChargeDate = new Date(newEnd.getTime() - leadDays * 24 * 60 * 60 * 1000);
          companyUpdate['billing.next_charge_on'] = formatKstDate(nextChargeDate);
        }

        // 3. All WRITEs
        tx.update(companyRef, companyUpdate);

        if (usersSnap && !usersSnap.empty && Array.isArray(usersSnap.docs) && usersSnap.docs.length > 0) {
          tx.update(usersSnap.docs[0].ref, {
            subscription_end_date: newEnd,
          });
        }

        tx.set(compensationRef, {
          company_code: cc,
          incident_id: incidentId,
          compensation_days: compensationDays,
          previous_end_date: company.subscription_end_date,
          new_end_date: newEnd,
          auto_pay_adjusted: isAutoPay,
          created_at: FieldValue.serverTimestamp(),
          created_by: adminSession.uid,
        });

        return true;
      });

      if (done) {
        compensated++;
      } else {
        skipped++;
      }
    }

    await logAuditEvent('COMPENSATE_INCIDENT', adminSession, {
      incident_id: incidentId,
      compensation_days: compensationDays,
      compensated,
      skipped,
      cursor: lastProcessedCc,
    });

    return NextResponse.json({
      success: true,
      incident_id: incidentId,
      compensation_days: compensationDays,
      compensated,
      skipped,
      next_cursor: companies.length === PAGE_SIZE ? lastProcessedCc : null,
    });
  } catch (error: any) {
    console.error('Error compensating incident:', error);
    return createErrorResponse('INTERNAL_ERROR: Failed to compensate incident.', 500);
  }
}
