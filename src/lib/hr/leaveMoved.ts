import { NextResponse } from 'next/server';

// 옛 Firestore 휴가 쓰기는 PG 로 옮겼다(PGR166). 미리보기·잔여·문서 보기 같은 읽기는 이관 전 기록 대조용으로 남긴다.
export const LEAVE_MOVED_CODE = 'LEAVE_MOVED_TO_PG';

export function leaveMovedResponse(movedTo: string) {
  return NextResponse.json({
    error: '휴가 기록은 새 인사 휴가 화면으로 옮겼습니다. 인사 > 휴가에서 진행해 주세요.',
    code: LEAVE_MOVED_CODE,
    moved_to: movedTo,
  }, { status: 410 });
}
