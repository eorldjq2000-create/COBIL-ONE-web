import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { hashPin, generatePinSalt } from '@/lib/production/pinVerification';

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.status !== 200 || !authResult.userData || !authResult.uid) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status !== 200 ? authResult.status : 401 });
    }
    const uid = authResult.uid;

    const body = await request.json();
    const { currentPin, newPin } = body;

    const targetUid = body.targetUid || body.uid || body.user_id;
    if (targetUid && targetUid !== uid) {
      return NextResponse.json(
        { error: '본인의 PIN만 설정할 수 있습니다.' },
        { status: 403 }
      );
    }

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
      const existingSalt = secSnap.exists ? secSnap.data()?.pin_salt : undefined;
      const hashedCurrentAttempt = hashPin(currentPin, existingSalt);
      if (existingPinHash !== hashedCurrentAttempt) {
        return NextResponse.json(
          { error: '현재 PIN이 일치하지 않습니다.' },
          { status: 400 }
        );
      }
    }

    const newSalt = generatePinSalt();
    const newPinHash = hashPin(newPin, newSalt);
    await secRef.set(
      {
        pin_hash: newPinHash,
        pin_salt: newSalt,
        updated_at: new Date()
      },
      { merge: true }
    );

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return apiError(err);
  }
}
