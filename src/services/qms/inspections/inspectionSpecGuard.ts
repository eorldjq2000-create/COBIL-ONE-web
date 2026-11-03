// 레거시 즉시 판정 전: 품목 식별자 필수 + 활성 검사 기준서가 있으면 차단 (route.ts 에서 분리, 조회 순서 그대로)
import { NextResponse } from 'next/server';

const SPEC_REQUIRED_MSG = '활성 검사 기준서가 존재하는 품목은 기준서 기반으로 검사를 실행해야 합니다.';

/** 차단해야 하면 400/409 응답, 통과면 null */
export async function assertNoActiveSpec(
  companyRef: FirebaseFirestore.DocumentReference,
  body: any,
): Promise<NextResponse | null> {
  const candidateKeys = Array.from(new Set([
    body.item?.item_id,
    body.item?.sku_code,
    body.item_code,
    body.item_id,
    body.item?.matCode,
  ].filter((k): k is string => typeof k === 'string' && k.trim().length > 0)));

  if (candidateKeys.length === 0) {
    return NextResponse.json({ error: '품목 식별자(item.item_id, sku_code 등)는 필수입니다.', code: 'ITEM_IDENTIFIER_REQUIRED' }, { status: 400 });
  }

  const inspType = body.inspection_type || 'INCOMING';
  for (const key of candidateKeys) {
    const matchSnap = await companyRef.collection('qms_specs').where('match_keys', 'array-contains', key).get();
    if (matchSnap.docs.some((d) => d.data().active === true && (!d.data().inspection_type || d.data().inspection_type === inspType))) {
      return NextResponse.json({ error: SPEC_REQUIRED_MSG, code: 'SPEC_REQUIRED' }, { status: 409 });
    }
    const itemKeySnap = await companyRef.collection('qms_specs').where('item_key', '==', key).get();
    if (itemKeySnap.docs.some((d) => d.data().active === true && (!d.data().inspection_type || d.data().inspection_type === inspType))) {
      return NextResponse.json({ error: SPEC_REQUIRED_MSG, code: 'SPEC_REQUIRED' }, { status: 409 });
    }
  }
  return null;
}
