"use client";

import { useState } from "react";
import { doc, getDoc, setDoc, updateDoc, serverTimestamp } from "firebase/firestore";
import { db, auth } from "@/lib/firebase";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { Users, LogOut } from "lucide-react";
import { signOut } from "firebase/auth";

export default function JoinCompanyPage() {
  const [companyCode, setCompanyCode] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const { currentUser, appUser } = useAuth();

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!db || !currentUser) {
      toast.error("인증 정보가 없습니다.");
      return;
    }

    setLoading(true);
    try {
      // 1. Validate Company Code
      const cleanCompanyCode = companyCode.trim().toUpperCase();
      const companyRef = doc(db, "Companies", cleanCompanyCode);
      const companySnap = await getDoc(companyRef);

      if (!companySnap.exists()) {
        throw new Error("유효하지 않은 회사 코드입니다.");
      }

      const companyData = companySnap.data();

      // 2. Set/Update Staff User Document
      await setDoc(doc(db, "Users", currentUser.uid), {
        uid: currentUser.uid,
        email: currentUser.email,
        company_code: cleanCompanyCode,
        company_name: companyData.company_name || null,
        role: "staff",
        joined_at: serverTimestamp(),
        user_name: currentUser.displayName || currentUser.email?.split('@')[0] || "직원",
        permission_level: 1,
        planType: companyData.planType || "COMPANY_5"
      }, { merge: true });

      toast.success("회사 코드가 확인되었습니다! 환영합니다.");
      router.push("/");

    } catch (error: any) {
      console.error(error);
      if (error.message.includes("유효하지 않은")) {
        toast.error(error.message);
      } else {
        toast.error(`에러: ${error.message}`);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
  };

  const handleCreatePersonalWorkspace = async () => {
    if (!db || !currentUser) return;
    
    setLoading(true);
    try {
      const companyRef = doc(db, "Companies", currentUser.uid);
      const companySnap = await getDoc(companyRef);
      
      if (!companySnap.exists()) {
        await setDoc(companyRef, {
          company_code: currentUser.uid,
          company_name: "개인용 창고",
          master_uid: currentUser.uid,
          planType: "PERSONAL",
          subscriptionStatus: "TRIAL",
          maxStaff: 0,
          maxLists: 3,
          created_at: serverTimestamp()
        });
      }

      await setDoc(doc(db, "Users", currentUser.uid), {
        uid: currentUser.uid,
        email: currentUser.email,
        company_code: currentUser.uid,
        company_name: "개인용 창고",
        role: "personal",
        planType: "PERSONAL",
        permission_level: 99,
        rank: "대표",
        user_name: currentUser.displayName || currentUser.email?.split('@')[0] || "사용자",
        subscriptionStatus: "TRIAL",
        maxStaff: 0,
        maxLists: 3,
        joined_at: serverTimestamp()
      }, { merge: true });

      toast.success("개인 작업실이 생성되었습니다.");
      router.push("/");
    } catch (error: any) {
      console.error(error);
      toast.error("개인 작업실 생성에 실패했습니다.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center p-4 bg-neutral-50 dark:bg-black">
      <div className="w-full max-w-md bg-white dark:bg-neutral-900 rounded-3xl p-8 shadow-xl border border-neutral-200 dark:border-neutral-800">
        <div className="flex flex-col items-center mb-8">
          <div className="p-3 bg-blue-50 dark:bg-blue-900/30 rounded-2xl mb-4">
            <Users className="w-8 h-8 text-blue-600 dark:text-blue-500" />
          </div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">소속 확인 필요</h1>
          <p className="text-neutral-500 text-sm mt-2 text-center leading-relaxed">
            현재 소속된 회사가 없습니다.<br/>
            (권한이 만료되었거나 삭제되었습니다)<br/>
            새로운 회사 코드를 입력해주세요.
          </p>
        </div>

        <form onSubmit={handleJoin} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
              회사 식별 코드 (8자리)
            </label>
            <input
              type="text"
              required
              maxLength={8}
              value={companyCode}
              onChange={(e) => setCompanyCode(e.target.value.toUpperCase())}
              className="w-full p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono text-center tracking-widest uppercase transition-shadow"
              placeholder="X7A9B2D4"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 mt-4 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl transition-colors disabled:opacity-50"
          >
            {loading ? "코드 확인 중..." : "확인 및 접속"}
          </button>

          <div className="flex items-center gap-4 mt-4">
            <button
              type="button"
              onClick={handleCreatePersonalWorkspace}
              disabled={loading}
              className="flex-1 py-3 text-neutral-600 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700 font-semibold rounded-xl transition-colors"
            >
              개인용으로 시작
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="flex-none p-3 text-red-600 bg-red-50 hover:bg-red-100 dark:bg-red-900/20 dark:hover:bg-red-900/40 rounded-xl transition-colors"
              title="로그아웃"
            >
              <LogOut className="w-6 h-6" />
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
