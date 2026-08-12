"use client";

import { useState } from "react";
import { createUserWithEmailAndPassword, sendEmailVerification } from "firebase/auth";
import { doc, getDoc, runTransaction, serverTimestamp } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { toast } from "sonner";
import { ChevronDown, ChevronUp, Building2 } from "lucide-react";
import PolicyModal, { PolicyType } from "@/components/PolicyModal";
import { useLanguage } from "@/contexts/LanguageContext";

export default function RegisterMasterPage() {
    const { t } = useLanguage();
  const [name, setName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [emailId, setEmailId] = useState("");
  const [emailDomain, setEmailDomain] = useState("@gmail.com");
  const [customDomain, setCustomDomain] = useState("");
  const [isDomainDropdownOpen, setIsDomainDropdownOpen] = useState(false);
  const [password, setPassword] = useState("");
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

  const generateCompanyCode = () => {
    return Math.random().toString(36).substring(2, 10).toUpperCase();
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!db) {
      toast.error("Firebase 환경변수가 설정되지 않았습니다.");
      return;
    }

    // 비밀번호 최소 8자 및 특수문자 검증
    if (password.length < 8) {
      toast.error("비밀번호는 최소 8자 이상이어야 합니다.");
      return;
    }
    const specialCharRegex = /[!@#$%^&*(),.?":{}|<>]/;
    if (!specialCharRegex.test(password)) {
      toast.error("비밀번호에 특수문자가 최소 1개 이상 포함되어야 합니다.");
      return;
    }

    if (!agreeTerms || !agreePrivacy) {
      toast.error("필수 약관에 동의해 주세요.");
      return;
    }

    setLoading(true);
    sessionStorage.setItem("isLoggingIn", "true");
    sessionStorage.setItem("loginTimestamp", Date.now().toString());
    
    try {
      const finalEmail = emailDomain === 'direct' ? `${emailId}@${customDomain}` : `${emailId}${emailDomain}`;

      const userCredential = await createUserWithEmailAndPassword(auth, finalEmail, password);
      const user = userCredential.user;

      const sessionId = Math.random().toString(36).substring(2) + Date.now().toString(36);
      localStorage.setItem("sessionId", sessionId);

      const token = await user.getIdToken();

      const res = await fetch("/api/auth/register-master", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          companyName,
          userName: name,
          agreeMarketing,
          sessionId
        })
      });

      const data = await res.json();

      if (!res.ok) {
        // If backend fails, we should ideally delete the auth user to prevent orphan, but for safety we let it be
        // or we can delete it here. Let's delete it so they can try again.
        await user.delete().catch(console.error);
        throw new Error(data.error || "회사 생성에 실패했습니다.");
      }

      await sendEmailVerification(user);

      toast.success("회사(대표자) 계정 생성이 완료되었습니다! 인증 메일을 확인해주세요.");
      router.push("/verify-email");
      
    } catch (error: any) {
      console.error(error);
      if (error.code === 'auth/email-already-in-use') {
        toast.error("이미 가입된 이메일입니다.");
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
          <Link href="/">
            <Image 
              src="/logo.png" 
              alt="COBIL-ONE" 
              width={277}
              height={96}
              priority
              className="h-24 w-auto mb-4 object-contain mix-blend-multiply dark:mix-blend-screen dark:invert dark:hue-rotate-180 transition-all cursor-pointer hover:scale-105" 
            />
          </Link>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">{t('회사 등록 (대표자)')}</h1>
          <p className="text-neutral-500 text-sm mt-2 text-center">
            {t('새로운 회사의 마스터 계정을 생성합니다.')}<br/>{t('가입 후 직원을 초대할 수 있습니다.')}</p>
        </div>

        <form onSubmit={handleRegister} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
              {t('회사명 (또는 상호명)')}</label>
            <input
              type="text"
              required
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className="w-full p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
              placeholder={t('코빌 주식회사')}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
              {t('대표자 이름')}</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
              placeholder={t('홍길동')}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
              {t('로그인 이메일')}</label>
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  required
                  value={emailId}
                  onChange={(e) => setEmailId(e.target.value)}
                  className="flex-1 p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
                  placeholder={t('아이디')}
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
                    <div className="absolute z-10 w-full mt-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-lg overflow-hidden animate-in fade-in zoom-in-95 duration-200">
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
              {t('비밀번호 (6자리 이상)')}</label>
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
                  {t('모두 동의합니다.')}</span>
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
                    <span className="text-sm text-neutral-600 dark:text-neutral-400">{t('(필수) 서비스 이용약관 동의')}</span>
                  </label>
                  <button 
                    type="button" 
                    onClick={() => { setModalType('terms'); setIsModalOpen(true); }}
                    className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-medium"
                  >
                    {t('전문보기')}</button>
                </div>
                
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-3 cursor-pointer flex-1">
                    <input 
                      type="checkbox"
                      checked={agreePrivacy}
                      onChange={(e) => setAgreePrivacy(e.target.checked)}
                      className="w-4 h-4 rounded border-neutral-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="text-sm text-neutral-600 dark:text-neutral-400">{t('(필수) 개인정보 수집 및 이용 동의')}</span>
                  </label>
                  <button 
                    type="button" 
                    onClick={() => { setModalType('privacy'); setIsModalOpen(true); }}
                    className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-medium"
                  >
                    {t('전문보기')}</button>
                </div>

                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-3 cursor-pointer flex-1">
                    <input 
                      type="checkbox"
                      checked={agreeMarketing}
                      onChange={(e) => setAgreeMarketing(e.target.checked)}
                      className="w-4 h-4 rounded border-neutral-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="text-sm text-neutral-600 dark:text-neutral-400">{t('(선택) 광고성 정보 수신 동의')}</span>
                  </label>
                  <button 
                    type="button" 
                    onClick={() => { setModalType('marketing'); setIsModalOpen(true); }}
                    className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-medium"
                  >
                    {t('전문보기')}</button>
                </div>
              </div>
            )}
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
            {t('이미 계정이 있으신가요?')}{" "}
            <Link href="/login" className="text-blue-600 dark:text-blue-400 font-medium hover:underline">
              {t('로그인하기')}</Link>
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
