// 2026-10-06 사용 중단: 화면·관리자앱 호출 0건. 요청마다 무작위 결제 ID 로 즉시 결제해 중복·동시 호출 시 이중 과금(COVBOOST 결함 1). 결제는 prepare-subscription → verify 경로가 맡는다.
import { NextRequest, NextResponse } from 'next/server';

const GONE_RESPONSE = {
  error: '이 업그레이드 경로는 더 이상 사용하지 않습니다. 요금제 화면에서 다시 진행해 주세요.',
};

export async function POST(_request?: NextRequest) {
  return NextResponse.json(GONE_RESPONSE, { status: 410 });
}

export async function GET(_request?: NextRequest) {
  return NextResponse.json(GONE_RESPONSE, { status: 410 });
}
