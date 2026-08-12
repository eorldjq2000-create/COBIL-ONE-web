"use client";

import { useState } from "react";
import { signInWithEmailAndPassword } from "firebase/auth";
import { auth, db } from "@/lib/firebase";
import { doc, updateDoc, getDoc, collection, query, where, getDocs, setDoc, deleteDoc } from "firebase/firestore";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { toast } from "sonner";
import { Package } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { getRouteLocale } from "@/utils/locale";

export default function LoginPage() {
  const { t, lang } = useLanguage();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [showSignupOptions, setShowSignupOptions] = useState(false);
  const router = useRouter();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    sessionStorage.setItem("isLoggingIn", "true");
    sessionStorage.setItem("loginTimestamp", Date.now().toString());
    try {
      const userCredential = await signInWithEmailAndPassword(auth, email, password);
      
      // 페이지 이동 전 서버사이드 쿠키 동기화 시도 (Race Condition 방지)
      try {
        const token = await userCredential.user.getIdToken();
        const res = await fetch("/api/auth/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken: token, token })
        });
        if (!res.ok) {
          console.warn("서버 세션 생성 응답 경고:", res.status);
        }
      } catch (sessionErr) {
        console.warn("서버 세션 생성 실패 (클라이언트 인증으로 진행):", sessionErr);
      }
      
      try {
        const sessionId = Math.random().toString(36).substring(2) + Date.now().toString(36);
        localStorage.setItem("sessionId", sessionId);
        await setDoc(doc(db, "Users", userCredential.user.uid), {
          sessionId: sessionId,
          email: email
        }, { merge: true });

        // Check Admins collection first
        const adminDoc = await getDoc(doc(db, "Admins", userCredential.user.uid));
        
        if (adminDoc.exists() || email === 'eorldjq2000@gmail.com') {
          toast.error("관리자 전용 웹앱을 통해 로그인해주세요.");
          sessionStorage.removeItem("isLoggingIn");
          await auth.signOut();
          return;
        }

        let userDoc = await getDoc(doc(db, "Users", userCredential.user.uid));
        let userData = userDoc.data();
        
        if (userData && userData.is_withdrawn === true) {
          toast.error("탈퇴 처리된 계정입니다. 고객센터로 문의해 주세요.");
          sessionStorage.removeItem("isLoggingIn");
          await auth.signOut();
          return;
        }
        
        // --- BULLETPROOF ACCOUNT RECOVERY LOGIC ---
        // Always check if there is a better orphaned document for this email
        const q = query(collection(db, "Users"), where("email", "==", email));
        const querySnapshot = await getDocs(q);
        
        let bestDoc = null;
        let highestLevel = -1;
        
        for (const d of querySnapshot.docs) {
           const data = d.data();
           let level = data.permission_level || 0;
           if (data.role === 'admin') level = 999;
           else if (data.role === 'master' || data.role === 'personal') level = Math.max(level, 99);
           
           // If levels are equal, prefer the one with a role, or if both have roles, prefer the one that is NOT the newly created shell doc
           if (level > highestLevel || (level === highestLevel && d.id !== userCredential.user.uid)) {
              highestLevel = level;
              bestDoc = d;
           }
        }
        
        // If the best document we found is NOT the current user's UID, it means they have an older, better orphaned account!
        // We MUST migrate it to their current UID!
        if (bestDoc && bestDoc.id !== userCredential.user.uid) {
           const oldData = bestDoc.data();
           
           // Migrate to new UID
           await setDoc(doc(db, "Users", userCredential.user.uid), {
             ...oldData,
             uid: userCredential.user.uid,
             sessionId: sessionId,
             migrated_from_uid: bestDoc.id
           });
           
           // If they are a master or admin, update the Companies document to point to the new UID
           if (oldData.role === 'master' || oldData.role === 'personal' || oldData.role === 'admin') {
             if (oldData.company_code) {
               await updateDoc(doc(db, "Companies", oldData.company_code), {
                 master_uid: userCredential.user.uid
               }).catch(console.error);
             }
           }
           
           // Delete the old document to prevent duplicates
           await deleteDoc(bestDoc.ref).catch(console.error);
           
           toast.success("기존 계정 권한이 성공적으로 복구되었습니다!");
           userDoc = await getDoc(doc(db, "Users", userCredential.user.uid));
        }
        // ------------------------------
        
        const isMobileDevice = typeof window !== 'undefined' && (/Mobile|Android|iP(hone|od|ad)/i.test(navigator.userAgent) || window.innerWidth < 768);
        const targetPath = isMobileDevice 
          ? `/${getRouteLocale(lang)}/mobile/dashboard` 
          : `/${getRouteLocale(lang)}/dashboard`;

        if (userData?.role === 'admin') {
          toast.error("관리자 전용 웹앱을 통해 로그인해주세요.");
          await auth.signOut();
          return;
        } else {
          toast.success("계정 확인 중...");
          router.push(targetPath);
        }
      } catch (dbError) {
        console.error("Database operation failed during login:", dbError);
        const isMobileDevice = typeof window !== 'undefined' && (/Mobile|Android|iP(hone|od|ad)/i.test(navigator.userAgent) || window.innerWidth < 768);
        const targetPath = isMobileDevice 
          ? `/${getRouteLocale(lang)}/mobile/dashboard` 
          : `/${getRouteLocale(lang)}/dashboard`;
        toast.success("로그인 성공 (일부 정보 불러오기 실패)");
        router.push(targetPath);
      }
    } catch (error: any) {
      console.error("Login auth error:", error);
      if (error.code === 'auth/user-not-found' || error.code === 'auth/wrong-password' || error.code === 'auth/invalid-credential') {
        toast.error("로그인 실패: 이메일이나 비밀번호를 확인해주세요.");
      } else if (error.code === 'auth/too-many-requests') {
        toast.error("너무 많은 로그인 시도가 있었습니다. 잠시 후 다시 시도해주세요.");
      } else {
        toast.error("로그인 처리 중 오류가 발생했습니다: " + (error.message || "알 수 없는 오류"));
      }
    } finally {
      sessionStorage.removeItem("isLoggingIn");
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center p-4 bg-neutral-50 dark:bg-black">
      <div className="w-full max-w-md bg-white dark:bg-neutral-900 rounded-3xl p-8 shadow-xl border border-neutral-200 dark:border-neutral-800">
        <div className="flex flex-col items-center mb-8">
          <Link href="/">
            <Image 
              src="/logo.png" 
              alt="COBIL-ONE" 
              width={369}
              height={128}
              priority
              className="h-32 w-auto mb-4 object-contain mix-blend-multiply dark:mix-blend-screen dark:invert dark:hue-rotate-180 transition-all cursor-pointer hover:scale-105" 
            />
          </Link>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">{t('로그인')}</h1>
          <p className="text-neutral-500 text-sm mt-2 text-center">
            {t('통합 재고 관리 시스템에 오신 것을 환영합니다.')}</p>
        </div>

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
              {t('이메일')}</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
              placeholder="name@company.com"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
              {t('비밀번호')}</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
              placeholder="••••••••"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl transition-colors disabled:opacity-50"
          >
            {loading ? "로그인 중..." : "로그인"}
          </button>
        </form>

        <div className="mt-4 text-center">
          <Link href="/forgot-password" className="text-sm text-neutral-500 hover:text-blue-600 dark:hover:text-blue-400 font-medium transition-colors">
            {t('비밀번호를 잊으셨나요?')}</Link>
        </div>

        <div className="mt-8 pt-6 border-t border-neutral-100 dark:border-neutral-800 flex flex-col gap-3">
          {!showSignupOptions ? (
            <button
              onClick={() => setShowSignupOptions(true)}
              className="w-full py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold rounded-xl shadow-md hover:shadow-lg transition-all text-center"
            >
              {t('회원가입')}</button>
          ) : (
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-300 flex flex-col gap-3">
              <Link 
                href="/register" 
                className="w-full py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold rounded-xl shadow-md hover:shadow-lg transition-all text-center"
              >
                {t('새로운 회사 등록 (대표자 가입)')}</Link>
              <Link 
                href="/register-staff" 
                className="w-full py-3 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-300 font-medium rounded-xl transition-colors text-center"
              >
                {t('초대 코드로 가입 (직원용)')}</Link>
              <button 
                onClick={() => setShowSignupOptions(false)}
                className="mt-2 text-sm text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300 transition-colors"
              >
                {t('취소')}</button>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
