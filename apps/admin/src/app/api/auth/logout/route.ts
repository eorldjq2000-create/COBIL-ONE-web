import { NextResponse } from 'next/server';

export async function POST() {
  const response = NextResponse.json({
    message: '로그아웃 되었습니다.',
  });

  // Clear HTTP-Only token cookie
  response.cookies.set({
    name: 'token',
    value: '',
    httpOnly: true,
    expires: new Date(0),
    path: '/',
  });

  return response;
}
