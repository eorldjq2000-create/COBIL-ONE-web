import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin } from '@/lib/api-auth';

const CONFIG_DOC_ID = 'maintenance';

export async function GET(request: NextRequest) {
  // Public access is allowed for GET to check if maintenance mode is on
  try {
    const doc = await adminDb.collection('system_config').doc(CONFIG_DOC_ID).get();
    if (!doc.exists) {
      return NextResponse.json({ isMaintenanceMode: false });
    }
    return NextResponse.json({ isMaintenanceMode: doc.data()?.is_active || false });
  } catch (error: any) {
    console.error('Error fetching system config:', error);
    return NextResponse.json({ error: 'Failed to fetch config' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const authResult = await verifyAdmin(request);
  if (authResult.error) {
    return NextResponse.json({ error: authResult.error }, { status: authResult.status });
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
