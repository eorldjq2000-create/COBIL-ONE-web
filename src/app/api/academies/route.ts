import { NextRequest, NextResponse } from 'next/server';
import { getUserFromRequest } from '@/lib/auth';
import { getAcademies } from '@/lib/googleSheets';

export async function GET(request: NextRequest) {
  try {
    // Check authentication
    const user = getUserFromRequest(request);
    if (!user) {
      return NextResponse.json(
        { message: '인증이 필요합니다. 먼저 로그인해 주세요.' },
        { status: 401 }
      );
    }

    const academies = await getAcademies();
    return NextResponse.json({ academies });
  } catch (error) {
    console.error('Fetch academies error:', error);
    return NextResponse.json(
      { message: '학원 목록을 불러오는 중 오류가 발생했습니다.', error: (error as Error).message },
      { status: 500 }
    );
  }
}
