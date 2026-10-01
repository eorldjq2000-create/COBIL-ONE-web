"use client";

import { useEffect, useState } from "react";
import { auth } from "@/lib/firebase";
import { sendEmailVerification, signOut } from "firebase/auth";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Mail, CheckCircle2, RefreshCw, LogOut } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

export default function VerifyEmailContent() {
    const { t } = useLanguage();
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const router = useRouter();

  // 쿨다운 타이머
  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (cooldown > 0) {
      timer = setInterval(() => setCooldown((prev) => prev - 1), 1000);
    }
    return () => clearInterval(timer);
  }, [cooldown]);

  // 페이지 진입 시 자동 발송 로직
  useEffect(() => {
    const unsubscribe = auth.onAuthStateChanged(async (user) => {
      if (user && !user.emailVerified) {
        // 이번 세션에서 자동 발송을 한 적이 없다면 발송
        if (!sessionStorage.getItem("autoVerificationSent")) {
          try {
            await sendEmailVerification(user);
            toast.success("인증 메일이 발송되었습니다. 이메일함을 확인해주세요!");
            setCooldown(60);
          } catch (error: any) {
            console.log("자동 발송 스킵 (이미 발송되었거나 너무 많은 요청):", error.code);
          } finally {
            sessionStorage.setItem("autoVerificationSent", "true");
          }
        }
      }
    });
    return () => unsubscribe();
  }, []);

  const handleResendEmail = async () => {
    if (!auth.currentUser) {
      toast.error("로그인 정보가 없습니다. 다시 로그인해주세요.");
      router.push("/login");
      return;
    }
    
    if (cooldown > 0) return;

    setLoading(true);
    try {
      await sendEmailVerification(auth.currentUser);
      toast.success("인증 메일이 재발송되었습니다. 이메일함을 확인해주세요!");
      setCooldown(60);
    } catch (error: any) {
      console.error("Email verification error:", error);
      if (error.code === 'auth/too-many-requests') {
        toast.error("요청이 너무 많습니다. 잠시 후 다시 시도해주세요.");
      } else {
        toast.error("메일 발송에 실패했습니다. 관리자에게 문의하세요.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCheckVerified = async () => {
    if (!auth.currentUser) {
      router.push("/login");
      return;
    }

    setChecking(true);
    try {
      // 파이어베이스에서 유저 정보 최신화
      await auth.currentUser.reload();
      
      if (auth.currentUser.emailVerified) {
        await auth.currentUser.getIdToken(true);
        toast.success("이메일 인증이 완료되었습니다! 환영합니다.");
        router.push("/");
      } else {
        toast.error("아직 이메일 인증이 완료되지 않았습니다. 메일함의 링크를 클릭해주세요.");
      }
    } catch (error) {
      console.error("Reload error:", error);
      toast.error("상태 확인 중 오류가 발생했습니다.");
    } finally {
      setChecking(false);
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    router.push("/login");
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-neutral-50 dark:bg-neutral-950 p-4">
      <div className="w-full max-w-md bg-white dark:bg-neutral-900 rounded-3xl shadow-xl border border-neutral-100 dark:border-neutral-800 p-8 flex flex-col items-center">
        
        <div className="w-16 h-16 bg-blue-100 dark:bg-blue-900/50 rounded-2xl flex items-center justify-center mb-6">
          <Mail className="w-8 h-8 text-blue-600 dark:text-blue-400" />
        </div>

        <h1 className="text-2xl font-bold text-neutral-900 dark:text-white mb-2 text-center">
          {t('이메일 인증이 필요합니다')}</h1>
        <p className="text-neutral-500 dark:text-neutral-400 text-center mb-8 text-sm">
          {t('가입 시 입력하신 이메일(')}<span className="font-semibold text-neutral-900 dark:text-white">{auth.currentUser?.email}</span>{t(')로 인증 링크를 발송해 드렸습니다.')}<br/><br/>
          <span className="text-red-500 font-medium">{t('※ 예전에 가입하신 기존 유저분들은 시스템 업데이트로 인해 인증 메일이 자동 발송되지 않았습니다. 반드시 아래의')}<b>{t('[인증 메일 다시 보내기]')}</b> {t('버튼을 직접 한 번 눌러주세요!')}</span>
        </p>

        <div className="w-full space-y-3">
          <button
            onClick={handleCheckVerified}
            disabled={checking}
            className="w-full py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold rounded-xl shadow-md transition-all flex items-center justify-center disabled:opacity-50"
          >
            {checking ? (
              <RefreshCw className="w-5 h-5 animate-spin mr-2" />
            ) : (
              <CheckCircle2 className="w-5 h-5 mr-2" />
            )}
            {t('인증 완료 확인 (새로고침)')}</button>

          <button
            onClick={handleResendEmail}
            disabled={loading || cooldown > 0}
            className="w-full py-3 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-900 dark:text-white font-semibold rounded-xl transition-all flex items-center justify-center disabled:opacity-50"
          >
            {loading ? "발송 중..." : cooldown > 0 ? `${cooldown}초 후 재발송 가능` : "인증 메일 다시 보내기"}
          </button>
        </div>

        <div className="mt-8 pt-6 border-t border-neutral-100 dark:border-neutral-800 w-full flex justify-center">
          <button
            onClick={handleLogout}
            className="flex items-center text-sm text-neutral-500 hover:text-neutral-900 dark:hover:text-white transition-colors"
          >
            <LogOut className="w-4 h-4 mr-1.5" />
            {t('다른 계정으로 로그인')}</button>
        </div>
        
        <p className="mt-6 text-xs text-center text-neutral-400 dark:text-neutral-500">
          {t('※ 메일이 오지 않을 경우,')}<span className="font-semibold text-neutral-500 dark:text-neutral-400">{t('스팸 메일함')}</span>{t('을 꼭 확인해 주세요.')}</p>

      </div>
    </div>
  );
}
