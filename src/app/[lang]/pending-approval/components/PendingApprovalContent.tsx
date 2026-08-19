"use client";

import React, { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { auth, db } from "@/lib/firebase";
import { signOut } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { useRouter } from "next/navigation";
import { ShieldAlert, LogOut, Loader2, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";

export default function PendingApprovalContent() {
  const { t, lang } = useLanguage();
  const { appUser } = useAuth();
  const router = useRouter();
  const [isApprovedRealtime, setIsApprovedRealtime] = useState<boolean | null>(null);

  useEffect(() => {
    if (!db || !appUser?.uid) return;

    // 실시간으로 유저의 승인 여부 감지
    const unsubscribe = onSnapshot(doc(db, "Users", appUser.uid), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (data.is_approved === true) {
          setIsApprovedRealtime(true);
          toast.success("가입이 승인되었습니다! 대시보드로 이동합니다.");
          
          // 약간의 지연 후 리다이렉트
          setTimeout(() => {
            router.push(`/${(lang || 'ko').toLowerCase()}/dashboard`);
          }, 1500);
        } else {
          setIsApprovedRealtime(false);
        }
      }
    }, (error) => {
      console.error("Realtime approval check error:", error);
    });

    return () => unsubscribe();
  }, [appUser?.uid, router]);

  const handleLogout = async () => {
    try {
      await signOut(auth);
      toast.success("로그아웃되었습니다.");
      router.push("/login");
    } catch {
      toast.error("로그아웃 실패");
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-neutral-50 dark:bg-neutral-950 p-4">
      <div className="w-full max-w-md bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-8 shadow-xl text-center space-y-6 animate-in fade-in zoom-in-95 duration-300">
        
        {isApprovedRealtime === true ? (
          <div className="flex flex-col items-center space-y-4">
            <div className="w-16 h-16 bg-green-100 dark:bg-green-900/30 rounded-2xl flex items-center justify-center">
              <CheckCircle2 className="w-10 h-10 text-green-600 dark:text-green-400 animate-bounce" />
            </div>
            <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">
              {t('가입 승인 완료!')}
            </h1>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              {t('잠시 후 대시보드로 이동합니다...')}
            </p>
            <Loader2 className="w-6 h-6 text-green-600 dark:text-green-400 animate-spin" />
          </div>
        ) : (
          <div className="flex flex-col items-center space-y-4">
            <div className="w-16 h-16 bg-amber-100 dark:bg-amber-900/30 rounded-2xl flex items-center justify-center">
              <ShieldAlert className="w-10 h-10 text-amber-600 dark:text-amber-400 animate-pulse" />
            </div>
            <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">
              {t('가입 승인 대기 중')}
            </h1>
            <div className="bg-neutral-50 dark:bg-neutral-950 p-4 rounded-2xl border border-neutral-100 dark:border-neutral-800 w-full text-left space-y-2">
              <p className="text-xs text-neutral-400 font-medium">{t('가입 신청 정보')}</p>
              <p className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">
                {t('이름:')}<span className="font-normal">{appUser?.user_name || "사용자"}</span>
              </p>
              <p className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">
                {t('소속:')}<span className="font-normal">{appUser?.company_name || "회사"}</span>
              </p>
              <p className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">
                {t('이메일:')}<span className="font-normal">{appUser?.email || "이메일"}</span>
              </p>
            </div>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 leading-relaxed">
              {t('대표자 또는 상급자(부장급 이상)가 [직원 관리] 메뉴에서 승인 처리를 해주어야 서비스 이용이 가능합니다.')}<br />
              {t('상급자에게 승인을 요청해 주세요.')}
            </p>
            
            <div className="pt-4 w-full">
              <button
                onClick={handleLogout}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 rounded-xl font-bold hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors"
              >
                <LogOut className="w-5 h-5" />
                {t('로그아웃')}
              </button>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
