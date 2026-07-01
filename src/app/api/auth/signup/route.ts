import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { getUsers, addUser, User } from '@/lib/googleSheets';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { email, password, name, role } = body;

    // 1. Validation
    if (!email || !password || !name || !role) {
      return NextResponse.json(
        { message: '모든 필드를 입력해 주세요.' },
        { status: 400 }
      );
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return NextResponse.json(
        { message: '올바른 이메일 형식이 아닙니다.' },
        { status: 400 }
      );
    }

    if (password.length < 6) {
      return NextResponse.json(
        { message: '비밀번호는 최소 6자 이상이어야 합니다.' },
        { status: 400 }
      );
    }

    const validRoles = ['학생', '학부모', '강사', '원장'];
    if (!validRoles.includes(role)) {
      return NextResponse.json(
        { message: '올바른 역할을 선택해 주세요 (학생, 학부모, 강사, 원장).' },
        { status: 400 }
      );
    }

    // 2. Check for duplicate email
    const users = await getUsers();
    const existingUser = users.find(
      (u) => u.email.toLowerCase() === email.toLowerCase()
    );

    if (existingUser) {
      return NextResponse.json(
        { message: '이미 가입된 이메일입니다.' },
        { status: 409 }
      );
    }

    // 3. Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // 4. Create new user entity
    const newUser: User = {
      user_id: crypto.randomUUID(),
      email: email.toLowerCase(),
      password: hashedPassword,
      name,
      role: role as User['role'],
      created_at: new Date().toISOString(),
    };

    // 5. Save to Google Sheets
    await addUser(newUser);

    return NextResponse.json(
      { message: '회원가입이 완료되었습니다.', user_id: newUser.user_id },
      { status: 201 }
    );
  } catch (error) {
    console.error('Signup error:', error);
    const errMsg = (error as Error).message || '';
    
    // Provide diagnostic information directly to help the user identify Sheets permission issues
    let friendlyMessage = '회원가입 처리 중 서버 오류가 발생했습니다.';
    if (errMsg.includes('caller does not have permission') || errMsg.includes('403') || errMsg.includes('permission')) {
      friendlyMessage = '구글 시트 접근 권한이 없습니다. 서비스 계정 이메일(class-find@class-find.iam.gserviceaccount.com)이 대상 구글 시트에 "편집자" 권한으로 공유되어 있는지 확인해 주세요.';
    } else if (errMsg.includes('auth') || errMsg.includes('credentials') || errMsg.includes('key')) {
      friendlyMessage = '구글 서비스 계정 인증에 실패했습니다. credentials 키 파일(.json)과 .env.local 설정을 점검해 주세요.';
    } else if (errMsg.includes('not found') || errMsg.includes('404')) {
      friendlyMessage = '연동된 구글 시트 혹은 시트 탭을 찾을 수 없습니다. 구글 시트 ID와 탭 이름(Users, Academies, SelectionLogs)을 확인해 주세요.';
    }

    return NextResponse.json(
      { 
        message: friendlyMessage, 
        error: errMsg 
      },
      { status: 500 }
    );
  }
}
