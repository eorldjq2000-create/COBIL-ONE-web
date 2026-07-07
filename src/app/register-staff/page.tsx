"use client";

import { useState } from "react";
import { createUserWithEmailAndPassword, sendEmailVerification } from "firebase/auth";
import { doc, getDoc, setDoc, serverTimestamp, collection, query, where, getDocs } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { toast } from "sonner";
import { Users, ChevronDown, ChevronUp } from "lucide-react";
import PolicyModal, { PolicyType } from "@/components/PolicyModal";

export default function RegisterStaffPage() {
  const [name, setName] = useState("");
  const [emailId, setEmailId] = useState("");
  const [emailDomain, setEmailDomain] = useState("@gmail.com");
  const [customDomain, setCustomDomain] = useState("");
  const [isDomainDropdownOpen, setIsDomainDropdownOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [companyCode, setCompanyCode] = useState("");
  const [loading, setLoading] = useState(false);

  // 약관 동의 상태
  const [isTermsExpanded, setIsTermsExpanded] = useState(false);
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [agreePrivacy, setAgreePrivacy] = useState(false);
  const [agreeMarketing, setAgreeMarketing] = useState(false);
  
  // 모달 상태
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalType, setModalType] = useState<PolicyType>('terms');

  const router = useRouter();

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!agreeTerms || !agreePrivacy) {
      toast.error("필수 약관에 동의해 주세요.");
      return;
    }

    if (!db) {
      toast.error("Firebase 환경변수가 설정되지 않았습니다.");
      return;
    }

    setLoading(true);
    sessionStorage.setItem("isLoggingIn", "true");
    sessionStorage.setItem("loginTimestamp", Date.now().toString());
    let authCreated = false;

    try {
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

      const finalEmail = emailDomain === 'direct' ? `${emailId}@${customDomain}` : `${emailId}${emailDomain}`;

      const userCredential = await createUserWithEmailAndPassword(auth, finalEmail, password);
      const user = userCredential.user;
      authCreated = true;

      let maxStaff = companyData.maxStaff || 1;
      if (companyData.planType === 'FREE') maxStaff = 1;
      const usersQuery = query(collection(db, "Users"), where("company_code", "==", cleanCompanyCode));
      const usersSnap = await getDocs(usersQuery);
      
      if (usersSnap.size >= maxStaff) {
        throw new Error(`회사의 직원 수 한도(${maxStaff}명)를 초과했습니다. 대표자에게 요금제 업그레이드를 요청하세요.`);
      }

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
        sessionId: sessionId,
        marketing_consent: agreeMarketing,
        marketing_consent_date: agreeMarketing ? new Date().toISOString() : null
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

      if (authCreated && auth.currentUser) {
         await auth.currentUser.delete().catch(console.error);
      }
    } finally {
      sessionStorage.removeItem("isLoggingIn");
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-4 bg-neutral-50 dark:bg-black">
      <div className="mb-8">
        <Link href="/">
          <Image src="/logo_transparent.png" alt="COBIL-ONE" width={180} height={48} className="object-contain h-10 w-auto block dark:hidden hover:opacity-80 transition-opacity" />
          <Image src="/logo_transparent_white.png" alt="COBIL-ONE" width={180} height={48} className="object-contain h-10 w-auto hidden dark:block hover:opacity-80 transition-opacity" />
        </Link>
      </div>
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

          <div className="mt-6 border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden bg-white dark:bg-neutral-950">
            <div 
              className="flex items-center justify-between p-4 cursor-pointer hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors"
              onClick={() => setIsTermsExpanded(!isTermsExpanded)}
            >
              <label 
                className="flex items-center gap-3 cursor-pointer flex-1"
                onClick={(e) => e.stopPropagation()}
              >
                <input 
                  type="checkbox"
                  checked={agreeTerms && agreePrivacy && agreeMarketing}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setAgreeTerms(checked);
                    setAgreePrivacy(checked);
                    setAgreeMarketing(checked);
                  }}
                  className="w-5 h-5 rounded border-neutral-300 text-blue-600 focus:ring-blue-500"
                />
                <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                  모두 동의합니다.
                </span>
              </label>
              {isTermsExpanded ? <ChevronUp className="w-5 h-5 text-neutral-500" /> : <ChevronDown className="w-5 h-5 text-neutral-500" />}
            </div>
            
            {isTermsExpanded && (
              <div className="p-4 bg-neutral-50 dark:bg-neutral-900/50 border-t border-neutral-200 dark:border-neutral-800 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-3 cursor-pointer flex-1">
                    <input 
                      type="checkbox"
                      checked={agreeTerms}
                      onChange={(e) => setAgreeTerms(e.target.checked)}
                      className="w-4 h-4 rounded border-neutral-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="text-sm text-neutral-600 dark:text-neutral-400">(필수) 서비스 이용약관 동의</span>
                  </label>
                  <button 
                    type="button" 
                    onClick={() => { setModalType('terms'); setIsModalOpen(true); }}
                    className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-medium"
                  >
                    전문보기
                  </button>
                </div>
                
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-3 cursor-pointer flex-1">
                    <input 
                      type="checkbox"
                      checked={agreePrivacy}
                      onChange={(e) => setAgreePrivacy(e.target.checked)}
                      className="w-4 h-4 rounded border-neutral-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="text-sm text-neutral-600 dark:text-neutral-400">(필수) 개인정보 수집 및 이용 동의</span>
                  </label>
                  <button 
                    type="button" 
                    onClick={() => { setModalType('privacy'); setIsModalOpen(true); }}
                    className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-medium"
                  >
                    전문보기
                  </button>
                </div>

                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-3 cursor-pointer flex-1">
                    <input 
                      type="checkbox"
                      checked={agreeMarketing}
                      onChange={(e) => setAgreeMarketing(e.target.checked)}
                      className="w-4 h-4 rounded border-neutral-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="text-sm text-neutral-600 dark:text-neutral-400">(선택) 광고성 정보 수신 동의</span>
                  </label>
                  <button 
                    type="button" 
                    onClick={() => { setModalType('marketing'); setIsModalOpen(true); }}
                    className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-medium"
                  >
                    전문보기
                  </button>
                </div>
              </div>
            )}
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
      <PolicyModal 
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        type={modalType}
      />
    </main>
  );
}
