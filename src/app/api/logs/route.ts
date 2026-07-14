import { NextRequest, NextResponse } from 'next/server';
import { getUserFromRequest } from '@/lib/auth';
import { addSelectionLog, SelectionLog } from '@/lib/googleSheets';

export async function POST(request: NextRequest) {
  try {
    // Check authentication
    const user = getUserFromRequest(request);
    if (!user) {
      return NextResponse.json(
        { message: '인증이 필요합니다.' },
        { status: 401 }
      );
    }

    const body = await request.json();
    const { academy_id } = body;

    if (!academy_id) {
      return NextResponse.json(
        { message: '학원 ID가 필요합니다.' },
        { status: 400 }
      );
    }

    const log: SelectionLog = {
      log_id: crypto.randomUUID(),
      user_id: user.user_id,
      academy_id,
      clicked_at: new Date().toISOString(),
    };

    await addSelectionLog(log);

    return NextResponse.json(
      { message: '로그가 성공적으로 기록되었습니다.', log },
      { status: 201 }
    );
  } catch (error) {
    console.error('Log selection error:', error);
    return NextResponse.json(
      { message: '로그를 저장하는 중 오류가 발생했습니다.', error: (error as Error).message },
      { status: 500 }
    );
  }
}
