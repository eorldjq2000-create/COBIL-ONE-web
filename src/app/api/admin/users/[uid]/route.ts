import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin } from '@/lib/api-auth';

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ uid: string }> }) {
  const authResult = await verifyAdmin(request);
  if (authResult.error) {
    return NextResponse.json({ error: authResult.error }, { status: authResult.status });
  }

  const { uid } = await params;

  try {
    const body = await request.json();
    const updateData: any = {};

    if (body.hasOwnProperty('is_blocked')) {
      updateData.is_blocked = body.is_blocked;
    }
    if (body.hasOwnProperty('subscription_status')) {
      updateData.subscription_status = body.subscription_status;
    }
    if (body.hasOwnProperty('role')) {
      updateData.role = body.role;
    }

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json({ error: 'No data to update' }, { status: 400 });
    }

    await adminDb.collection('Users').doc(uid).update(updateData);

    return NextResponse.json({ success: true, updated: updateData });
  } catch (error: any) {
    console.error('Error updating user:', error);
    return NextResponse.json({ error: 'Failed to update user' }, { status: 500 });
  }
}
