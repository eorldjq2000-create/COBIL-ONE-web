"use client";

import { useState } from "react";
import { createUserWithEmailAndPassword, sendEmailVerification } from "firebase/auth";
import { doc, getDoc, runTransaction, serverTimestamp } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Building2, ChevronDown } from "lucide-react";

export default function RegisterMasterPage() {
  const [name, setName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [emailId, setEmailId] = useState("");
  const [emailDomain, setEmailDomain] = useState("@gmail.com");
  const [customDomain, setCustomDomain] = useState("");
  const [isDomainDropdownOpen, setIsDomainDropdownOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const generateCompanyCode = () => {
    return Math.random().toString(36).substring(2, 10).toUpperCase();
  };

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
      // 이메일 합치기
      const finalEmail = emailDomain === 'direct' ? `${emailId}@${customDomain}` : `${emailId}${emailDomain}`;

      // 1. Create Auth User
      const userCredential = await createUserWithEmailAndPassword(auth, finalEmail, password);
      const user = userCredential.user;
      authCreated = true;

      // 2. Generate Unique Company Code
      let company_code = "";
      let isUnique = false;
      let attempts = 0;
      
      while (!isUnique && attempts < 5) {
        company_code = generateCompanyCode();
        const snap = await getDoc(doc(db, "Companies", company_code));
        if (!snap.exists()) isUnique = true;
        attempts++;
      }

      if (!isUnique) {
        throw new Error("고유 회사 코드를 생성하지 못했습니다. 다시 시도해주세요.");
      }

      // 3. Transaction to create Companies and Users records safely
      await runTransaction(db, async (transaction) => {
        const companyRef = doc(db, "Companies", company_code);
        const companyDoc = await transaction.get(companyRef);
        
        if (companyDoc.exists()) {
          throw new Error("Code Collision"); // 찰나의 순간 중복 발생 시
        }

        transaction.set(companyRef, {
          company_code,
          company_name: companyName,
          master_uid: user.uid,
          planType: "FREE",
          subscriptionStatus: "FREE",
          maxStaff: 1,
          maxLists: 9999,
          created_at: serverTimestamp()
        });

        const userRef = doc(db, "Users", user.uid);
        
        const sessionId = Math.random().toString(36).substring(2) + Date.now().toString(36);
        localStorage.setItem("sessionId", sessionId);

        transaction.set(userRef, {
          uid: user.uid,
          email: user.email,
          company_code,
          company_name: companyName,
          role: "master",
          user_name: name,
          permission_level: 99,
          planType: "FREE",
          subscriptionStatus: "FREE",
          maxStaff: 1,
          maxLists: 9999,
          joined_at: serverTimestamp(),
          sessionId: sessionId
        });
      });

      await sendEmailVerification(user);

      toast.success("회사(대표자) 계정 생성이 완료되었습니다! 인증 메일을 확인해주세요.");
      router.push("/verify-email");
      
    } catch (error: any) {
      console.error(error);
      if (error.code === 'auth/email-already-in-use') {
        toast.error("이미 가입된 이메일입니다.");
      } else if (error.message === "Code Collision") {
        toast.error("코드 생성 충돌이 발생했습니다. 다시 시도해주세요.");
      } else {
        toast.error(error.message || "회원가입 중 오류가 발생했습니다.");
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
            <Building2 className="w-8 h-8 text-blue-600 dark:text-blue-500" />
          </div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">회사 등록 (대표자)</h1>
          <p className="text-neutral-500 text-sm mt-2 text-center">
            새로운 회사의 마스터 계정을 생성합니다.<br/>가입 후 직원을 초대할 수 있습니다.
          </p>
        </div>

        <form onSubmit={handleRegister} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
              회사명 (또는 상호명)
            </label>
            <input
              type="text"
              required
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className="w-full p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
              placeholder="코빌 주식회사"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
              대표자 이름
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
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  required
                  value={emailId}
                  onChange={(e) => setEmailId(e.target.value)}
                  className="flex-1 p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
                  placeholder="아이디"
                />
                <div className="relative flex-1">
                  <button
                    type="button"
                    onClick={() => setIsDomainDropdownOpen(!isDomainDropdownOpen)}
                    className="w-full flex items-center justify-between p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow text-neutral-700 dark:text-neutral-300"
                  >
                    <span>{emailDomain === 'direct' ? '직접입력' : emailDomain}</span>
                    <ChevronDown className="w-4 h-4 text-neutral-400" />
                  </button>
                  
                  {isDomainDropdownOpen && (
                    <div translate="no" className="absolute z-10 w-full mt-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-lg overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                      {[
                        { value: "@gmail.com", label: "@gmail.com" },
                        { value: "@naver.com", label: "@naver.com" },
                        { value: "@daum.net", label: "@daum.net" },
                        { value: "@kakao.com", label: "@kakao.com" },
                        { value: "direct", label: "직접입력 (Custom)" }
                      ].map((option) => (
                        <button
                          key={option.value}
                          type="button"
                          onClick={() => {
                            setEmailDomain(option.value);
                            if (option.value !== 'direct') setCustomDomain('');
                            setIsDomainDropdownOpen(false);
                          }}
                          className={`w-full text-left px-4 py-3 text-sm hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors ${emailDomain === option.value ? 'bg-blue-50 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400 font-semibold' : 'text-neutral-700 dark:text-neutral-300'}`}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              {emailDomain === 'direct' && (
                <div className="flex items-center gap-2">
                  <span className="text-neutral-500 font-medium px-2">@</span>
                  <input
                    type="text"
                    required
                    value={customDomain}
                    onChange={(e) => setCustomDomain(e.target.value)}
                    className="flex-1 p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
                    placeholder="company.com"
                  />
                </div>
              )}
            </div>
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
            {loading ? "계정 생성 중..." : "회사 생성 및 가입"}
          </button>
        </form>

        <div className="mt-6 pt-6 border-t border-neutral-100 dark:border-neutral-800 text-center flex flex-col gap-2">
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
