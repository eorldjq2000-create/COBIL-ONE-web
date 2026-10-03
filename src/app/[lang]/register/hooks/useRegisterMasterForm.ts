"use client";

import { useState } from "react";
import { createUserWithEmailAndPassword, sendEmailVerification } from "firebase/auth";
import { auth, db } from "@/lib/firebase";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PolicyType } from "@/components/PolicyModal";

export function useRegisterMasterForm() {
  const [name, setName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [emailId, setEmailId] = useState("");
  const [emailDomain, setEmailDomain] = useState("@gmail.com");
  const [customDomain, setCustomDomain] = useState("");
  const [isDomainDropdownOpen, setIsDomainDropdownOpen] = useState(false);
  const [password, setPassword] = useState("");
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
    if (!db) {
      toast.error("Firebase 환경변수가 설정되지 않았습니다.");
      return;
    }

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

      const sessionId = crypto.randomUUID();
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
          agreeTerms,
          agreePrivacy,
          agreeMarketing,
          sessionId
        })
      });

      const data = await res.json();

      if (!res.ok) {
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

  const handleOpenPolicyModal = (type: PolicyType) => {
    setModalType(type);
    setIsModalOpen(true);
  };

  return {
    name,
    setName,
    companyName,
    setCompanyName,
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
