"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { verifyPasswordResetCode, confirmPasswordReset } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { toast } from "sonner";
import { Lock, ArrowRight, ShieldCheck, Mail } from "lucide-react";
import Link from "next/link";
import { useLanguage } from "@/contexts/LanguageContext";

function AuthActionContent() {
    const { t } = useLanguage();
  const searchParams = useSearchParams();
  const router = useRouter();
  
  const mode = searchParams.get("mode");
  const oobCode = searchParams.get("oobCode");

  const [email, setEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (mode === "resetPassword" && oobCode) {
      verifyPasswordResetCode(auth, oobCode)
        .then((emailRes) => {
          setEmail(emailRes);
          setVerifying(false);
        })
        .catch((err) => {
          console.error("Invalid or expired action code.", err);
          setError("유효하지 않거나 만료된 링크입니다. 비밀번호 찾기를 다시 시도해주세요.");
          setVerifying(false);
        });
    } else {
      setError("잘못된 접근입니다.");
      setVerifying(false);
    }
  }, [mode, oobCode]);

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oobCode) return;

    if (newPassword !== confirmPassword) {
      toast.error("새 비밀번호와 재확인 비밀번호가 일치하지 않습니다.");
      return;
    }

    const specialCharRegex = /[!@#$%^&*(),.?":{}|<>]/;
    if (!specialCharRegex.test(newPassword)) {
      toast.error("새 비밀번호에 특수문자가 최소 1개 이상 포함되어야 합니다.");
      return;
    }

    setLoading(true);
    try {
      await confirmPasswordReset(auth, oobCode, newPassword);
      setSuccess(true);
      toast.success("비밀번호가 성공적으로 변경되었습니다.");
    } catch (err: any) {
      console.error(err);
      toast.error("비밀번호 변경에 실패했습니다. 링크가 만료되었을 수 있습니다.");
    } finally {
      setLoading(false);
    }
  };

  if (verifying) {
    return (
      <div className="flex flex-col items-center justify-center space-y-4">
        <div className="w-12 h-12 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin" />
        <p className="text-neutral-500 dark:text-neutral-400 font-medium">{t('링크 유효성을 확인하는 중...')}</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center space-y-6 text-center">
        <div className="w-20 h-20 bg-red-100 dark:bg-red-900/30 rounded-full flex items-center justify-center">
          <ShieldCheck className="w-10 h-10 text-red-500 dark:text-red-400" />
        </div>
        <div>
          <h2 className="text-2xl font-bold text-neutral-900 dark:text-white mb-2">{t('링크가 만료되었습니다')}</h2>
          <p className="text-neutral-500 dark:text-neutral-400">{error}</p>
        </div>
        <Link 
          href="/forgot-password"
          className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl transition-colors flex items-center justify-center gap-2"
        >
          {t('비밀번호 다시 찾기')}<ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    );
  }

  if (success) {
    return (
      <div className="flex flex-col items-center justify-center space-y-6 text-center">
        <div className="w-20 h-20 bg-green-100 dark:bg-green-900/30 rounded-full flex items-center justify-center">
          <ShieldCheck className="w-10 h-10 text-green-600 dark:text-green-400" />
        </div>
        <div>
          <h2 className="text-2xl font-bold text-neutral-900 dark:text-white mb-2">{t('비밀번호 변경 완료!')}</h2>
          <p className="text-neutral-500 dark:text-neutral-400">{t('성공적으로 비밀번호가 재설정되었습니다.')}<br/>{t('이제 새 비밀번호로 로그인할 수 있습니다.')}</p>
        </div>
        <Link 
          href="/login"
          className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl transition-colors flex items-center justify-center gap-2 w-full max-w-xs"
        >
          {t('로그인하러 가기')}<ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    );
  }

  return (
    <div className="w-full">
      <div className="flex flex-col items-center mb-8">
        <div className="w-16 h-16 bg-indigo-100 dark:bg-indigo-900/30 rounded-2xl flex items-center justify-center mb-4 shadow-sm border border-indigo-200 dark:border-indigo-800">
          <Lock className="w-8 h-8 text-indigo-600 dark:text-indigo-400" />
        </div>
        <h1 className="text-3xl font-black tracking-tight bg-gradient-to-br from-indigo-600 to-purple-600 bg-clip-text text-transparent text-center">
          {t('새 비밀번호 설정')}</h1>
        <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-3 text-center flex items-center justify-center gap-1.5 bg-white dark:bg-neutral-800 px-3 py-1.5 rounded-full border border-neutral-200 dark:border-neutral-700 shadow-sm font-medium">
          <Mail className="w-4 h-4 text-neutral-400" /> {email}
        </p>
      </div>

      <form onSubmit={handleResetPassword} className="space-y-5">
        <div className="space-y-1">
          <label htmlFor="page-input-1" className="text-sm font-bold text-neutral-700 dark:text-neutral-300 ml-1">{t('새 비밀번호')}</label>
          <input id="page-input-1"
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            required
            placeholder={t('특수문자 포함 필수')}
            className="w-full px-5 py-3.5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl text-neutral-900 dark:text-white placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all shadow-sm"
          />
          <p className="text-xs text-indigo-600 dark:text-indigo-400 mt-1.5 ml-2 font-medium">{t('* 특수문자(!@#$ 등)가 최소 1개 이상 포함되어야 합니다.')}</p>
        </div>

        <div className="space-y-1">
          <label htmlFor="page-input-2" className="text-sm font-bold text-neutral-700 dark:text-neutral-300 ml-1">{t('새 비밀번호 확인')}</label>
          <input id="page-input-2"
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
            placeholder={t('비밀번호를 다시 입력하세요')}
            className="w-full px-5 py-3.5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl text-neutral-900 dark:text-white placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all shadow-sm"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full py-3.5 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white font-bold rounded-xl transition-all shadow-md hover:shadow-lg disabled:opacity-50 disabled:cursor-not-allowed mt-2"
        >
          {loading ? "변경 중..." : "비밀번호 변경하기"}
        </button>
      </form>
    </div>
  );
}

export default function AuthActionPage() {
  return (
    <main className="min-h-screen bg-neutral-50 dark:bg-neutral-950 flex flex-col justify-center items-center p-4 relative overflow-hidden">
      {/* Background Orbs */}
      <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-indigo-500/10 dark:bg-indigo-500/5 rounded-full blur-3xl mix-blend-multiply dark:mix-blend-screen -z-10 animate-blob" />
      <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-purple-500/10 dark:bg-purple-500/5 rounded-full blur-3xl mix-blend-multiply dark:mix-blend-screen -z-10 animate-blob animation-delay-2000" />

      <div className="w-full max-w-md p-8 bg-white/80 dark:bg-neutral-900/80 backdrop-blur-xl rounded-3xl shadow-xl border border-neutral-100 dark:border-neutral-800 relative z-10">
        <Suspense fallback={
          <div className="flex flex-col items-center justify-center space-y-4 py-10">
            <div className="w-12 h-12 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin" />
          </div>
        }>
          <AuthActionContent />
        </Suspense>
      </div>
    </main>
  );
}
