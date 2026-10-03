import { NextResponse } from 'next/server';

export async function requestConcession(
  inspRef: FirebaseFirestore.DocumentReference,
  reason: string | undefined,
  uid: string | undefined,
  user_name: string | undefined
) {
  if (!reason || typeof reason !== 'string' || reason.trim().length < 5) {
    return NextResponse.json({ error: '특채 요청 사유는 5자 이상 작성해야 합니다.' }, { status: 400 });
  }
  const inspSnap = await inspRef.get();
  if (!inspSnap.exists) {
    return NextResponse.json({ error: '검사 문서를 찾을 수 없습니다.' }, { status: 404 });
  }
  const inspData = inspSnap.data()!;
  if (inspData.judgment !== 'FAIL' || inspData.status !== 'NCR_TRIGGERED') {
    return NextResponse.json(
      { error: '불합격(FAIL / NCR_TRIGGERED) 처리된 검사만 특채 승인을 요청할 수 있습니다.', code: 'NOT_CONCESSIBLE' },
      { status: 409 }
    );
  }
  const nowIso = new Date().toISOString();
  await inspRef.update({
    concession_request: {
      requested_by: uid,
      requested_by_name: user_name || '검사원',
      requested_at: nowIso,
      reason: reason.trim(),
      status: 'PENDING',
    },
    updated_at: nowIso,
  });
  return NextResponse.json({ success: true, message: '특채 승인 요청이 등록되었습니다.' });
}
