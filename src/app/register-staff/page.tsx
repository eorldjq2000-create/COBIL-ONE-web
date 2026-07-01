"use client";

import { useState } from "react";
import { createUserWithEmailAndPassword, sendEmailVerification } from "firebase/auth";
import { doc, getDoc, setDoc, serverTimestamp, collection, query, where, getDocs } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Users } from "lucide-react";

export default function RegisterStaffPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [companyCode, setCompanyCode] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!db) {
      toast.error("Firebase 환경변수가 설정되지 않았습니다.");
      return;
    }

    setLoading(true);
    sessionStorage.setItem("isLoggingIn", "true");
    let authCreated = false;

    try {
      // 1. Validate Company Code BEFORE creating Auth user
      const cleanCompanyCode = companyCode.trim().toUpperCase();
      const companyRef = doc(db, "Companies", cleanCompanyCode);
      const companySnap = await getDoc(companyRef);

      if (!companySnap.exists()) {
        throw new Error("유효하지 않은 회사 코드입니다.");
      }

      const companyData = companySnap.data();

      if (companyData.planType === "PERSONAL") {
        throw new Error("개인용 체험판 계정에는 직원을 가입시킬 수 없습니다.");
      }

      // 2. Check Staff Limit FIRST (before creating auth user if possible)
      // We can't query Users without auth if we don't have permission. But we opened permission!
      // Wait, we need to create Auth user to query Users? Actually, our rules now allow read if getUserCompanyCode() == null.
      // But they need to be authenticated. So yes, create Auth User first.
      
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      const user = userCredential.user;
      authCreated = true;

      // 3. Check Staff Limit
      const maxStaff = companyData.maxStaff || 5;
      const usersQuery = query(collection(db, "Users"), where("company_code", "==", cleanCompanyCode));
      const usersSnap = await getDocs(usersQuery);
      
      if (usersSnap.size >= maxStaff) {
        throw new Error(`회사의 직원 수 한도(${maxStaff}명)를 초과했습니다. 대표자에게 요금제 업그레이드를 요청하세요.`);
      }

      // 3. Create Staff User Document
      const sessionId = Math.random().toString(36).substring(2) + Date.now().toString(36);
      localStorage.setItem("sessionId", sessionId);

      await setDoc(doc(db, "Users", user.uid), {
        uid: user.uid,
        email: user.email,
        company_code: cleanCompanyCode,
        company_name: companyData.company_name || null,
        role: "staff",
        user_name: name,
        permission_level: 1,
        joined_at: serverTimestamp(),
        sessionId: sessionId
      });

      await sendEmailVerification(user);

      toast.success("직원 계정 가입이 완료되었습니다! 인증 메일을 확인해주세요.");
      router.push("/verify-email");

    } catch (error: any) {
      console.error(error);
      if (error.code === 'auth/email-already-in-use') {
        toast.error("이미 가입된 계정입니다. 로그인 화면으로 이동하여 로그인 후 회사 코드를 입력해주세요.");
      } else if (error.message.includes("유효하지 않은") || error.message.includes("한도")) {
        toast.error(error.message);
      } else {
        toast.error(`에러: ${error.message}`);
      }

      // Rollback Auth user creation on ANY error if we created it in this attempt
      if (authCreated && auth.currentUser) {
         await auth.currentUser.delete().catch(console.error);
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
          <div className="p-3 bg-blue-50 dark:bg-blue-900/30 rounded-2xl mb-4">
            <Users className="w-8 h-8 text-blue-600 dark:text-blue-500" />
          </div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">직원 가입</h1>
          <p className="text-neutral-500 text-sm mt-2 text-center">
            대표자에게 전달받은 회사 코드를 입력하여<br/>소속 직원으로 가입합니다.
          </p>
        </div>

        <form onSubmit={handleRegister} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
              회사 코드 (8자리)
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

          <div className="pt-4 border-t border-neutral-100 dark:border-neutral-800">
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
              이름 (사내 표출용)
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
              placeholder="직원 이름"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
              로그인 이메일
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
              placeholder="staff@company.com"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
              비밀번호 (6자리 이상)
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
              placeholder="••••••••"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 mt-4 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl transition-colors disabled:opacity-50"
          >
            {loading ? "가입 검증 중..." : "인증 후 직원 가입"}
          </button>
        </form>

        <div className="mt-6 pt-6 border-t border-neutral-100 dark:border-neutral-800 text-center">
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            이미 계정이 있으신가요?{" "}
            <Link href="/login" className="text-blue-600 dark:text-blue-400 font-medium hover:underline">
              로그인하기
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
