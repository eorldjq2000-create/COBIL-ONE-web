"use client";

import { useState } from "react";
import { signInWithEmailAndPassword, getMultiFactorResolver } from "firebase/auth";
import { auth, db } from "@/lib/firebase";
import { doc, updateDoc, getDoc, collection, query, where, getDocs, setDoc, deleteDoc } from "firebase/firestore";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import { getRouteLocale } from "@/utils/locale";

export function useLoginFlow() {
  const { lang } = useLanguage();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [mfaResolver, setMfaResolver] = useState<any>(null);
  const [isMfaOpen, setIsMfaOpen] = useState(false);
  const router = useRouter();

  const handleMfaSuccess = async (userCredential: any) => {
    setIsMfaOpen(false);
    setMfaResolver(null);
    await processPostLogin(userCredential);
  };

  const processPostLogin = async (userCredential: any) => {
    setLoading(true);
    try {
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
        const q = query(collection(db, "Users"), where("email", "==", email));
        const querySnapshot = await getDocs(q);
        
        let bestDoc = null;
        let highestLevel = -1;
        
        for (const d of querySnapshot.docs) {
           const data = d.data();
           let level = data.permission_level || 0;
           if (data.role === 'admin') level = 999;
           else if (data.role === 'master' || data.role === 'personal') level = Math.max(level, 99);
           
           if (level > highestLevel || (level === highestLevel && d.id !== userCredential.user.uid)) {
              highestLevel = level;
              bestDoc = d;
           }
        }
        
        if (bestDoc && bestDoc.id !== userCredential.user.uid) {
           const oldData = bestDoc.data();
           
           await setDoc(doc(db, "Users", userCredential.user.uid), {
             ...oldData,
             uid: userCredential.user.uid,
             sessionId: sessionId,
             migrated_from_uid: bestDoc.id
           });
           
           if (oldData.role === 'master' || oldData.role === 'personal' || oldData.role === 'admin') {
             if (oldData.company_code) {
               await updateDoc(doc(db, "Companies", oldData.company_code), {
                 master_uid: userCredential.user.uid
               }).catch(console.error);
             }
           }
           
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
    } finally {
      sessionStorage.removeItem("isLoggingIn");
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    sessionStorage.setItem("isLoggingIn", "true");
    sessionStorage.setItem("loginTimestamp", Date.now().toString());
    try {
      const userCredential = await signInWithEmailAndPassword(auth, email, password);
      await processPostLogin(userCredential);
    } catch (error: any) {
      console.error("Login auth error:", error);
      if (error.code === "auth/multi-factor-auth-required") {
        const resolver = getMultiFactorResolver(auth, error);
        setMfaResolver(resolver);
        setIsMfaOpen(true);
        setLoading(false);
        return;
      }

      if (error.code === 'auth/user-not-found' || error.code === 'auth/wrong-password' || error.code === 'auth/invalid-credential') {
        toast.error("로그인 실패: 이메일이나 비밀번호를 확인해주세요.");
      } else if (error.code === 'auth/too-many-requests') {
        toast.error("너무 많은 로그인 시도가 있었습니다. 잠시 후 다시 시도해주세요.");
      } else {
        toast.error("로그인 처리 중 오류가 발생했습니다: " + (error.message || "알 수 없는 오류"));
      }
      sessionStorage.removeItem("isLoggingIn");
      setLoading(false);
    }
  };

  return {
    email,
    setEmail,
    password,
    setPassword,
    loading,
    handleLogin,
    mfaResolver,
    isMfaOpen,
    setIsMfaOpen,
    handleMfaSuccess
  };
}
