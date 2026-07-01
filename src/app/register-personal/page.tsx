"use client";

import { useState } from "react";
import { createUserWithEmailAndPassword, sendEmailVerification } from "firebase/auth";
import { doc, runTransaction, serverTimestamp } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { User as UserIcon } from "lucide-react";

export default function RegisterPersonalPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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
      // 1. Create Auth User
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      const user = userCredential.user;
      authCreated = true;

      // 2. Transaction to create Users and Companies (Personal) records
      await runTransaction(db, async (transaction) => {
        const companyRef = doc(db, "Companies", user.uid); // use UID as company code
        const companyDoc = await transaction.get(companyRef);
        
        if (companyDoc.exists()) {
          throw new Error("이미 개인용 데이터가 존재합니다.");
        }

        transaction.set(companyRef, {
          company_code: user.uid,
          company_name: "개인용 창고",
          master_uid: user.uid,
          planType: "PERSONAL",
          subscriptionStatus: "TRIAL",
          maxStaff: 0,
          maxLists: 3,
          created_at: serverTimestamp()
        });

        const userRef = doc(db, "Users", user.uid);
        const sessionId = Math.random().toString(36).substring(2) + Date.now().toString(36);
        localStorage.setItem("sessionId", sessionId);

        transaction.set(userRef, {
          uid: user.uid,
          email: user.email,
          company_code: user.uid,
          company_name: "개인용 창고",
          role: "personal",
          user_name: name,
          planType: "PERSONAL",
          subscriptionStatus: "TRIAL",
          maxStaff: 0,
          maxLists: 3,
          joined_at: serverTimestamp(),
          sessionId: sessionId
        });
      });

      await sendEmailVerification(user);

      toast.success("개인용 체험판 계정 생성이 완료되었습니다! 인증 메일을 확인해주세요.");
      router.push("/verify-email");
      
    } catch (error: any) {
      console.error(error);
      if (error.code === 'auth/email-already-in-use') {
        toast.error("이미 가입된 이메일입니다.");
      } else {
        toast.error(`에러: ${error.message}`);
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
          <div className="p-3 bg-green-50 dark:bg-green-900/30 rounded-2xl mb-4">
            <UserIcon className="w-8 h-8 text-green-600 dark:text-green-500" />
          </div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">개인용 회원가입 (체험판)</h1>
          <p className="text-neutral-500 text-sm mt-2 text-center">
            혼자서 사용할 수 있는 체험판 계정입니다.<br/>(창고 1개, 폴더 최대 3개 제한)
          </p>
        </div>

        <form onSubmit={handleRegister} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
              이름
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
              placeholder="홍길동"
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
              placeholder="user@example.com"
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
            className="w-full py-3 mt-4 bg-green-600 hover:bg-green-700 text-white font-semibold rounded-xl transition-colors disabled:opacity-50"
          >
            {loading ? "계정 생성 중..." : "개인용 계정 만들기"}
          </button>
        </form>

        <div className="mt-6 pt-6 border-t border-neutral-100 dark:border-neutral-800 text-center flex flex-col gap-2">
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            기업용 계정이 필요하신가요?{" "}
            <Link href="/register" className="text-blue-600 dark:text-blue-400 font-medium hover:underline">
              대표자 가입하기
            </Link>
          </p>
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
