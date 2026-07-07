import { NextResponse } from 'next/server';
import { adminDb as db } from '@/lib/firebase-admin';

export async function GET() {
  try {
    const snap = await db.collection('Companies').limit(1).get();
    return NextResponse.json({ success: true, count: snap.size });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
