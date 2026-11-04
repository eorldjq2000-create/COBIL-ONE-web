import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { FieldValue } from 'firebase-admin/firestore';
import { toKstDate } from '@/lib/kst';
import { DEFAULT_BILLING_POLICY, clampBillingPolicy } from '@/lib/billing/billingPolicy';
import { calculateIncidentDurationHours, calculateCompensationDays } from '@/lib/billing/slaCompensation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    await verifyAdmin(request);
  } catch (err: any) {
    const msg = err.message || 'AUTH_FAILED';
    const status = msg.includes('AUTH_FORBIDDEN') ? 403 : msg.includes('AUTH') ? 401 : 500;
    return createErrorResponse(msg, status);
  }

  try {
    let snapshot;
    try {
      snapshot = await adminDb.collection('Incidents').orderBy('created_at', 'desc').get();
    } catch {
      snapshot = await adminDb.collection('Incidents').get();
    }

    const incidents = snapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));

    return NextResponse.json({
      success: true,
      incidents,
    });
  } catch (error: any) {
    console.error('Error fetching incidents:', error);
    return createErrorResponse(error.message || 'Failed to fetch incidents', 500);
  }
}

export async function POST(request: NextRequest) {
  let adminSession;
  try {
    adminSession = await verifyAdmin(request);
  } catch (err: any) {
    const msg = err.message || 'AUTH_FAILED';
    const status = msg.includes('AUTH_FORBIDDEN') ? 403 : msg.includes('AUTH') ? 401 : 500;
    return createErrorResponse(msg, status);
  }

  try {
    const body = await request.json().catch(() => ({}));
    const { title, started_at, ended_at, exempt_reason, description } = body || {};

    if (!title || typeof title !== 'string' || title.trim().length === 0) {
      return createErrorResponse('INVALID_REQUEST: title is required and cannot be empty.', 400);
    }

    const startDate = toKstDate(started_at);
    const endDate = toKstDate(ended_at);

    if (!startDate || !endDate) {
      return createErrorResponse('INVALID_REQUEST: started_at and ended_at must be valid date strings.', 400);
    }

    if (endDate.getTime() <= startDate.getTime()) {
      return createErrorResponse('INVALID_REQUEST: ended_at must be strictly after started_at.', 400);
    }

    const durationHours = calculateIncidentDurationHours(startDate, endDate);

    // 정책 조회 (없으면 기본값)
    const policyDoc = await adminDb.collection('SystemConfig').doc('BillingPolicy').get();
    const policy = policyDoc.exists ? clampBillingPolicy(policyDoc.data()) : DEFAULT_BILLING_POLICY;

    const exemptReasonClean =
      exempt_reason && typeof exempt_reason === 'string' && exempt_reason.trim().length > 0
        ? exempt_reason.trim()
        : null;

    const calculatedDays = calculateCompensationDays(durationHours, policy.sla_tiers, exemptReasonClean);

    const newIncident = {
      title: title.trim(),
      description: typeof description === 'string' ? description.trim() : '',
      started_at: startDate.toISOString(),
      ended_at: endDate.toISOString(),
      duration_hours: durationHours,
      exempt_reason: exemptReasonClean,
      calculated_days: calculatedDays,
      status: 'REGISTERED',
      compensated_count: 0,
      created_by: adminSession.email || adminSession.uid,
      created_at: FieldValue.serverTimestamp(),
    };

    const docRef = await adminDb.collection('Incidents').add(newIncident);

    await logAuditEvent('CREATE_INCIDENT', adminSession, {
      incident_id: docRef.id,
      title: newIncident.title,
      duration_hours: durationHours,
      calculated_days: calculatedDays,
    });

    return NextResponse.json({
      success: true,
      incident: {
        id: docRef.id,
        ...newIncident,
      },
    });
  } catch (error: any) {
    console.error('Error creating incident:', error);
    return createErrorResponse(error.message || 'Failed to create incident', 500);
  }
}
