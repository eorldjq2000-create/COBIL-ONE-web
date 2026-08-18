'use client';

import React, { useState, useEffect } from 'react';
import { sendPasswordResetEmail } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { toast } from 'sonner';
import Link from 'next/link';
import { ArrowLeft, Mail, ExternalLink } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";

// 이메일 정규식 검증
const isValidEmail = (email: string) => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
};

// 도메인별 딥링크 매핑
const getMailboxLink = (email: string) => {
  const lowerEmail = email.toLowerCase();
  if (lowerEmail.includes('@gmail.com')) return { name: 'Google Mail', url: 'https://mail.google.com/' };
  if (lowerEmail.includes('@naver.com')) return { name: '네이버 메일', url: 'https://mail.naver.com/' };
  if (lowerEmail.includes('@daum.net') || lowerEmail.includes('@hanmail.net')) return { name: '다음 메일', url: 'https://mail.daum.net/' };
  if (lowerEmail.includes('@nate.com')) return { name: '네이트 메일', url: 'https://mail.nate.com/' };
  if (lowerEmail.includes('@kakao.com')) return { name: '카카오 메일', url: 'https://mail.kakao.com/' };
  return null;
};

export default function ForgotPasswordContent() {
    const { t } = useLanguage();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [isSent, setIsSent] = useState(false);

  // 60초 쿨다운 타이머 처리
  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (cooldown > 0) {
      timer = setInterval(() => {
        setCooldown((prev) => prev - 1);
      }, 1000);
    } else {
      setIsSent(false);
    }
    return () => clearInterval(timer);
  }, [cooldown]);

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();

    if (cooldown > 0) return;

    const trimmedEmail = email.trim();

    // 1. 프론트엔드 정규식 검증 가드
    if (!trimmedEmail || !isValidEmail(trimmedEmail)) {
      toast.error('올바른 이메일 형식을 입력해 주세요.');
      return;
    }

    setLoading(true);
    
    try {
      await sendPasswordResetEmail(auth, trimmedEmail);
    } catch (error: any) {
      console.error('Password reset email error:', error);
      toast.error(`이메일 발송 실패: ${error.message}`);
      setLoading(false);
      return;
    } finally {
      setLoading(false);
      // 무조건 성공 메시지 출력
      toast.success('회원 정보와 일치할 경우 재설정 메일이 발송되었습니다.');
      // 3. 60초 쿨다운 시작 및 딥링크 활성화
      setCooldown(60);
      setIsSent(true);
    }
  };

  const mailbox = getMailboxLink(email);

  return (
    <main className="min-h-screen bg-neutral-50 dark:bg-neutral-950 flex flex-col justify-center items-center p-4 relative overflow-hidden">
      <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-blue-500/10 dark:bg-blue-500/5 rounded-full blur-3xl mix-blend-multiply dark:mix-blend-screen -z-10 animate-blob" />
      <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-indigo-500/10 dark:bg-indigo-500/5 rounded-full blur-3xl mix-blend-multiply dark:mix-blend-screen -z-10 animate-blob animation-delay-2000" />

      <div className="w-full max-w-md p-8 bg-white/80 dark:bg-neutral-900/80 backdrop-blur-xl rounded-3xl shadow-xl border border-neutral-100 dark:border-neutral-800">
        
        <div className="flex flex-col items-center mb-8">
          <div className="w-16 h-16 bg-blue-100 dark:bg-blue-900/30 rounded-2xl flex items-center justify-center mb-4">
            <Mail className="w-8 h-8 text-blue-600 dark:text-blue-400" />
          </div>
          <h1 className="text-3xl font-black tracking-tight bg-gradient-to-br from-blue-600 to-indigo-600 bg-clip-text text-transparent text-center">
            {t('비밀번호 찾기')}</h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-2 text-center">
            {t('가입하신 이메일을 입력하시면,')}<br/>{t('임시 비밀번호 재설정 링크를 보내드립니다.')}</p>
        </div>

        <form onSubmit={handleResetPassword} className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="forgot-email" className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 ml-1">{t('이메일 주소')}</label>
            <input
              id="forgot-email"
              type="email"
              placeholder="example@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={loading || cooldown > 0}
              className="w-full px-4 py-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none transition-all disabled:opacity-60"
            />
          </div>

          <button
            type="submit"
            disabled={loading || cooldown > 0}
            className="w-full py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold rounded-xl shadow-md hover:shadow-lg transition-all text-center flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? "발송 중..." : cooldown > 0 ? `${cooldown}초 후 재발송 가능` : "재설정 링크 발송"}
          </button>
        </form>

        <p className="mt-4 text-xs text-center text-neutral-400 dark:text-neutral-500">
          {t('※ 메일이 오지 않을 경우,')}<span className="font-semibold text-neutral-500 dark:text-neutral-400">{t('스팸 메일함')}</span>{t('을 꼭 확인해 주세요.')}</p>

        {/* 4. 스마트 메일함 딥링크 렌더링 */}
        {isSent && mailbox && (
          <div className="mt-6 pt-6 border-t border-neutral-100 dark:border-neutral-800 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <p className="text-sm text-neutral-600 dark:text-neutral-400 text-center mb-3">
              {t('가입하신 메일함으로 바로 이동하시겠어요?')}</p>
            <a 
              href={mailbox.url} 
              target="_blank" 
              rel="noopener noreferrer"
              className="w-full py-3 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-900 dark:text-white font-medium rounded-xl transition-colors flex items-center justify-center gap-2"
            >
              <ExternalLink className="w-4 h-4" />
              {mailbox.name} {t('확인하기')}</a>
          </div>
        )}

        {/* 5. 복귀 네비게이션 */}
        <div className="mt-8 pt-6 border-t border-neutral-100 dark:border-neutral-800 flex justify-center">
          <Link 
            href="/login" 
            className="flex items-center gap-2 text-neutral-500 dark:text-neutral-400 hover:text-blue-600 dark:hover:text-blue-400 font-medium transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            {t('로그인 화면으로 돌아가기')}</Link>
        </div>
      </div>
    </main>
  );
}
