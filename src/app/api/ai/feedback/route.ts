import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';

export async function POST(req: Request) {
  try {
    const { type, query, response, reason, user_id } = await req.json();

    if (!type || !query || !response) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const feedbackRef = adminDb.collection('AiFeedbacks').doc();
    await feedbackRef.set({
      type,
      query,
      response,
      reason: reason || null,
      user_id: user_id || 'anonymous',
      created_at: new Date()
    });

    return NextResponse.json({ success: true, id: feedbackRef.id });
  } catch (error: any) {
    console.error('AI Feedback API Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
