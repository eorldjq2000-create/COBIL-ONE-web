"use client";

import { useState } from "react";
import { createUserWithEmailAndPassword, sendEmailVerification } from "firebase/auth";
import { auth, db } from "@/lib/firebase";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PolicyType } from "@/components/PolicyModal";

export function useRegisterStaffForm() {
  const [name, setName] = useState("");
  const [emailId, setEmailId] = useState("");
  const [emailDomain, setEmailDomain] = useState("@gmail.com");
  const [customDomain, setCustomDomain] = useState("");
  const [isDomainDropdownOpen, setIsDomainDropdownOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [company_code, setCompanyCode] = useState("");
  const [loading, setLoading] = useState(false);

  // 약관 동의 상태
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

    const specialCharRegex = /[!@#$%^&*(),.?":{}|<>]/;
    if (!specialCharRegex.test(password)) {
      toast.error("비밀번호에 특수문자가 최소 1개 이상 포함되어야 합니다.");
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
      const finalEmail = emailDomain === 'direct' ? `${emailId}@${customDomain}` : `${emailId}${emailDomain}`;

      const userCredential = await createUserWithEmailAndPassword(auth, finalEmail, password);
      const user = userCredential.user;
      authCreated = true;

      const sessionId = Math.random().toString(36).substring(2) + Date.now().toString(36);
      localStorage.setItem("sessionId", sessionId);

      const token = await user.getIdToken();

      const res = await fetch("/api/auth/register-staff", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          company_code: company_code.trim().toUpperCase(),
          userName: name,
          agreeMarketing,
          sessionId
        })
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "직원 가입에 실패했습니다.");
      }

      await sendEmailVerification(user);

      toast.success("직원 계정 가입이 완료되었습니다! 인증 메일을 확인해주세요.");
      router.push("/verify-email");

    } catch (error: any) {
      console.error(error);
      if (error.code === 'auth/email-already-in-use') {
        toast.error("이미 가입된 계정입니다. 로그인 화면으로 이동하여 로그인 후 회사 코드를 입력해주세요.");
      } else {
        toast.error(error.message || "회원가입 중 오류가 발생했습니다.");
      }

      if (authCreated && auth.currentUser) {
         await auth.currentUser.delete().catch(console.error);
      }
    } finally {
      sessionStorage.removeItem("isLoggingIn");
      setLoading(false);
    }
  };

  const handleOpenPolicyModal = (type: PolicyType) => {
    setModalType(type);
    setIsModalOpen(true);
  };

  return {
    name,
    setName,
    emailId,
    setEmailId,
    emailDomain,
    setEmailDomain,
    customDomain,
    setCustomDomain,
    isDomainDropdownOpen,
    setIsDomainDropdownOpen,
    password,
    setPassword,
    company_code,
    setCompanyCode,
    loading,
    agreeTerms,
    setAgreeTerms,
    agreePrivacy,
    setAgreePrivacy,
    agreeMarketing,
    setAgreeMarketing,
    isModalOpen,
    setIsModalOpen,
    modalType,
    handleRegister,
    handleOpenPolicyModal,
  };
}
