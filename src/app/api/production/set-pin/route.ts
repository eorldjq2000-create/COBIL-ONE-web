import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { hashPin } from '@/lib/production/pinVerification';

export async function POST(request: NextRequest) {
  try {
    const { status, userData, uid, error } = await verifyUser(request);
    if (status !== 200 || !userData || !uid) {
      return NextResponse.json({ error: error || 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { currentPin, newPin } = body;

    if (!newPin || typeof newPin !== 'string' || !/^\d{4,6}$/.test(newPin)) {
      return NextResponse.json(
        { error: 'PIN은 4~6자리 숫자로 입력해야 합니다.' },
        { status: 400 }
      );
    }

    const adminDb = getAdminDb();
    const userRef = adminDb.collection('Users').doc(uid);
    const userSnap = await userRef.get();

    if (!userSnap.exists) {
      return NextResponse.json({ error: '사용자를 찾을 수 없습니다.' }, { status: 404 });
    }

    const secRef = userRef.collection('Private').doc('security');
    const secSnap = await secRef.get();
    const existingPinHash = secSnap.exists ? secSnap.data()?.pin_hash : undefined;

    // 기존 PIN이 이미 등록되어 있는 경우 현재 PIN 검증 필수
    if (existingPinHash) {
      if (!currentPin) {
        return NextResponse.json(
          { error: '기존 PIN을 입력해주세요.' },
          { status: 400 }
        );
      }
      const hashedCurrentAttempt = hashPin(currentPin);
      if (existingPinHash !== hashedCurrentAttempt) {
        return NextResponse.json(
          { error: '현재 PIN이 일치하지 않습니다.' },
          { status: 400 }
        );
      }
    }

    const newPinHash = hashPin(newPin);
    await secRef.set(
      {
        pin_hash: newPinHash,
        updated_at: new Date()
      },
      { merge: true }
    );

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('[API set-pin error]:', err);
    return NextResponse.json(
      { error: err.message || 'PIN 설정 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
