import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse } from '@/lib/auth/verifyAdmin';

const CONFIG_DOC_ID = 'maintenance';

export async function GET(_request: NextRequest) {
  // Public access is allowed for GET to check if maintenance mode is on
  try {
    const doc = await adminDb.collection('system_config').doc(CONFIG_DOC_ID).get();
    if (!doc.exists) {
      return NextResponse.json({ isMaintenanceMode: false, schedules: [] });
    }
    const data = doc.data();
    return NextResponse.json({
      isMaintenanceMode: data?.is_active || false,
      message: data?.message || '',
      schedules: data?.schedules || [],
    });
  } catch (error: any) {
    console.error('Error fetching system config:', error);
    return NextResponse.json({ error: 'Failed to fetch config' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await verifyAdmin(request);
    if (!session.superAdmin) {
      return createErrorResponse('AUTH_FORBIDDEN: Super admin privileges required.', 403);
    }
  } catch (error: any) {
    const msg = error?.message || 'AUTH_REQUIRED';
    const status = msg.includes('AUTH_FORBIDDEN') ? 403 : msg.includes('AUTH') ? 401 : 500;
    return createErrorResponse(status === 500 ? 'Internal server error' : msg, status);
  }

  try {
    const { isMaintenanceMode } = await request.json();

    await adminDb.collection('system_config').doc(CONFIG_DOC_ID).set({
      is_active: isMaintenanceMode,
      updated_at: new Date()
    }, { merge: true });

    return NextResponse.json({ success: true, isMaintenanceMode });
  } catch (error: any) {
    console.error('Error updating system config:', error);
    return NextResponse.json({ error: 'Failed to update config' }, { status: 500 });
  }
}
