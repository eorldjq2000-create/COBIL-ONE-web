import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';
import {
  validateScheduleWindow,
  checkScheduleOverlap,
  MaintenanceSchedule,
} from '../scheduleValidation';

const CONFIG_DOC_ID = 'maintenance';

const CreateScheduleSchema = z.object({
  starts_at: z.string().min(1),
  ends_at: z.string().min(1),
  message: z.string().optional().default('시스템 점검 중입니다.'),
  notice_hours_before: z.number().min(0).optional().default(24),
});

const CancelScheduleSchema = z.object({
  id: z.string().min(1),
});

function handleAuthError(err: unknown) {
  const errStr = String(err);
  const status = errStr.includes('AUTH_FORBIDDEN') ? 403 : errStr.includes('AUTH') ? 401 : 500;
  return createErrorResponse(errStr.includes('AUTH') ? 'AUTH_FAILED' : 'INTERNAL_ERROR', status);
}

export async function GET(req: NextRequest) {
  try {
    await verifyAdmin(req);
    const doc = await adminDb.collection('system_config').doc(CONFIG_DOC_ID).get();
    const schedules: MaintenanceSchedule[] = doc.data()?.schedules || [];
    return NextResponse.json({ success: true, schedules });
  } catch (err: unknown) {
    if (String(err).includes('AUTH')) return handleAuthError(err);
    return createErrorResponse('INTERNAL_ERROR', 500);
  }
}

export async function POST(req: NextRequest) {
  let session;
  try {
    session = await verifyAdmin(req);
  } catch (err: unknown) {
    return handleAuthError(err);
  }

  const rateResult = await checkRateLimit(`admin_maint_sched_${session.uid}`, 20, 60);
  if (!rateResult.success) {
    return createErrorResponse('RATE_LIMIT_EXCEEDED: Too many requests.', 429);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return createErrorResponse('INVALID_REQUEST: Failed to parse JSON.', 400);
  }

  const parsed = CreateScheduleSchema.safeParse(body);
  if (!parsed.success) {
    return createErrorResponse('INVALID_REQUEST: Invalid fields.', 400);
  }

  const windowCheck = validateScheduleWindow(
    parsed.data.starts_at,
    parsed.data.ends_at,
    parsed.data.notice_hours_before
  );
  if (!windowCheck.valid) {
    return createErrorResponse(`INVALID_REQUEST: ${windowCheck.error}`, 400);
  }

  try {
    const docRef = adminDb.collection('system_config').doc(CONFIG_DOC_ID);
    const doc = await docRef.get();
    const existing: MaintenanceSchedule[] = doc.data()?.schedules || [];

    const overlapCheck = checkScheduleOverlap(parsed.data, existing);
    if (overlapCheck.overlaps) {
      return createErrorResponse('SCHEDULE_OVERLAP: Overlaps with existing schedule.', 409);
    }

    const newSchedule: MaintenanceSchedule = {
      id: `sched_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      starts_at: new Date(parsed.data.starts_at).toISOString(),
      ends_at: new Date(parsed.data.ends_at).toISOString(),
      message: parsed.data.message,
      notice_hours_before: parsed.data.notice_hours_before,
      status: 'SCHEDULED',
      created_at: new Date().toISOString(),
    };

    const nextSchedules = [...existing, newSchedule];
    await docRef.set({ schedules: nextSchedules, updated_at: new Date() }, { merge: true });

    await logAuditEvent('MAINTENANCE_SCHEDULE_CREATE', session, {
      schedule_id: newSchedule.id,
      starts_at: newSchedule.starts_at,
      ends_at: newSchedule.ends_at,
    });

    return NextResponse.json({ success: true, schedule: newSchedule });
  } catch {
    return createErrorResponse('INTERNAL_ERROR', 500);
  }
}

export async function PATCH(req: NextRequest) {
  let session;
  try {
    session = await verifyAdmin(req);
  } catch (err: unknown) {
    return handleAuthError(err);
  }

  const rateResult = await checkRateLimit(`admin_maint_cancel_${session.uid}`, 20, 60);
  if (!rateResult.success) {
    return createErrorResponse('RATE_LIMIT_EXCEEDED: Too many requests.', 429);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return createErrorResponse('INVALID_REQUEST: Failed to parse JSON.', 400);
  }

  const parsed = CancelScheduleSchema.safeParse(body);
  if (!parsed.success) {
    return createErrorResponse('INVALID_REQUEST: Missing schedule ID.', 400);
  }

  try {
    const docRef = adminDb.collection('system_config').doc(CONFIG_DOC_ID);
    const doc = await docRef.get();
    const data = doc.data() || {};
    const existing: MaintenanceSchedule[] = data.schedules || [];

    const targetIdx = existing.findIndex((s) => s.id === parsed.data.id);
    if (targetIdx === -1) {
      return createErrorResponse('SCHEDULE_NOT_FOUND', 404);
    }

    const target = existing[targetIdx];
    const updatedSchedule: MaintenanceSchedule = {
      ...target,
      status: 'CANCELLED',
      updated_at: new Date().toISOString(),
    };
    existing[targetIdx] = updatedSchedule;

    const updates: Record<string, any> = {
      schedules: existing,
      updated_at: new Date(),
    };
    if (data.active_schedule_id === target.id) {
      updates.is_active = false;
      updates.active_schedule_id = null;
    }

    await docRef.set(updates, { merge: true });

    await logAuditEvent('MAINTENANCE_SCHEDULE_CANCEL', session, {
      schedule_id: target.id,
    });

    return NextResponse.json({ success: true, schedule: updatedSchedule });
  } catch {
    return createErrorResponse('INTERNAL_ERROR', 500);
  }
}
