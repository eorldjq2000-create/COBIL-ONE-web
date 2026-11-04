import { NextResponse } from 'next/server';
import { withCronRun } from '@/lib/cron/withCronRun';
import { adminDb } from '@/lib/firebase-admin';
import {
  constantTimeCompare,
  createErrorResponse,
  logAuditEvent,
  SYSTEM_ACTOR,
} from '@/lib/auth/verifyAdmin';
import { processMaintenanceSchedules } from './cronLogic';
import { MaintenanceConfig } from '../../admin/system/scheduleValidation';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const CONFIG_DOC_ID = 'maintenance';

async function handleGet(req: Request) {
  try {
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret) {
      console.error('[CRON_MAINTENANCE_FATAL] CRON_SECRET is not configured.');
      return createErrorResponse('CONFIG_ERROR: CRON_SECRET not configured.', 500);
    }

    const authHeader = req.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return createErrorResponse('AUTH_MISSING: Bearer token is required.', 401);
    }

    const token = authHeader.slice(7).trim();
    if (!constantTimeCompare(token, cronSecret)) {
      console.warn('[CRON_MAINTENANCE_WARN] Invalid cron secret provided.');
      return createErrorResponse('AUTH_FAILED: Invalid cron secret token.', 401);
    }

    const now = new Date();
    const docRef = adminDb.collection('system_config').doc(CONFIG_DOC_ID);
    const snap = await docRef.get();
    const currentConfig: MaintenanceConfig = snap.exists ? (snap.data() as MaintenanceConfig) : { is_active: false };

    const result = processMaintenanceSchedules(currentConfig, now);

    if (result.changed) {
      await docRef.set(result.updatedConfig, { merge: true });
      await logAuditEvent('CRON_MAINTENANCE_SCHEDULE', SYSTEM_ACTOR, {
        actions: result.actionsTaken,
        activatedCount: result.activatedCount,
        completedCount: result.completedCount,
        is_active: result.updatedConfig.is_active,
        timestamp: now.toISOString(),
      });
    }

    return NextResponse.json({
      success: true,
      changed: result.changed,
      actions: result.actionsTaken,
      processedCount: result.activatedCount + result.completedCount,
      timestamp: now.toISOString(),
    });
  } catch (error) {
    console.error('[CRON_MAINTENANCE_ERROR] Cron execution failed:', error);
    return createErrorResponse('CRON_JOB_FAILED', 500);
  }
}

export const GET = withCronRun('maintenance-schedule', handleGet);
