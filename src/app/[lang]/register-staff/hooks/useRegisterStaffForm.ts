"use client";

import { useState, useEffect } from "react";
import { createUserWithEmailAndPassword, sendEmailVerification } from "firebase/auth";
import { auth, db } from "@/lib/firebase";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PolicyType } from "@/components/PolicyModal";
import { useLanguage } from "@/contexts/LanguageContext";
import { readInviteFromHash } from "@/lib/hr/staffInvites/inviteHash";

export function useRegisterStaffForm() {
  const { t } = useLanguage();
  const [name, setName] = useState("");
  const [emailId, setEmailId] = useState("");
  const [emailDomain, setEmailDomain] = useState("@gmail.com");
  const [customDomain, setCustomDomain] = useState("");
  const [isDomainDropdownOpen, setIsDomainDropdownOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [company_code, setCompanyCode] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [loading, setLoading] = useState(false);

  // 약관 동의 상태
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [agreePrivacy, setAgreePrivacy] = useState(false);
  const [agreeMarketing, setAgreeMarketing] = useState(false);

  // 모달 상태
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalType, setModalType] = useState<PolicyType>('terms');

  const router = useRouter();

  useEffect(() => {
    if (typeof window !== "undefined" && window.location.hash) {
      const code = readInviteFromHash(window.location.hash);
      if (code) {
        setInviteCode(code);
        const cleanUrl = window.location.pathname + window.location.search;
        window.history.replaceState(null, "", cleanUrl);
      }
    }
  }, []);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!agreeTerms || !agreePrivacy) {
      toast.error(t("필수 약관에 동의해 주세요."));
      return;
    }

    const specialCharRegex = /[!@#$%^&*(),.?":{}|<>]/;
    if (!specialCharRegex.test(password)) {
      toast.error(t("비밀번호에 특수문자가 최소 1개 이상 포함되어야 합니다."));
      return;
    }

    if (!db) {
      toast.error(t("Firebase 환경변수가 설정되지 않았습니다."));
      return;
    }

    setLoading(true);
    let authCreated = false;

    try {
      const finalEmail = emailDomain === 'direct' ? `${emailId}@${customDomain}` : `${emailId}${emailDomain}`;

      const userCredential = await createUserWithEmailAndPassword(auth, finalEmail, password);
      const user = userCredential.user;
      authCreated = true;

      const sessionId = crypto.randomUUID();
      const token = await user.getIdToken();

      const payload: Record<string, unknown> = {
        company_code: company_code.trim().toUpperCase(),
        userName: name,
        agreeTerms,
        agreePrivacy,
        agreeMarketing,
        sessionId,
      };

      if (inviteCode.trim()) {
        payload.invite_code = inviteCode.trim();
      }

      const res = await fetch("/api/auth/register-staff", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        let msg = data.error || t("직원 가입에 실패했습니다.");
        if (data.code === 'INVALID_INVITE') {
          msg = t("초대 코드가 올바르지 않거나 만료되었습니다.");
        } else if (data.code === 'RATE_LIMITED') {
          msg = t("너무 많은 가입 시도가 발생했습니다. 잠시 후 다시 시도해주세요.");
        } else if (data.code === 'LIMIT_EXCEEDED') {
          msg = t("회사의 직원 수 한도를 초과했습니다.");
        } else if (data.code === 'INVALID_INPUT') {
          msg = t("입력값이 올바르지 않습니다.");
        } else if (data.code === 'DUPLICATE_EMPLOYEE_ID') {
          msg = t("이미 등록되었거나 초대 대기 중인 사번이 있습니다.");
        } else if (data.code === 'ALREADY_REGISTERED') {
          msg = t("이미 가입된 유저이거나 소속된 회사가 있습니다.");
        }
        throw new Error(msg);
      }

      await sendEmailVerification(user);

      toast.success(t("직원 계정 가입이 완료되었습니다! 인증 메일을 확인해주세요."));
      router.push("/verify-email");

    } catch (error: unknown) {
      const err = error as { code?: string; message?: string };
      if (err.code === 'auth/email-already-in-use') {
        toast.error(t("이미 가입된 계정입니다. 로그인 화면으로 이동하여 로그인 후 회사 코드를 입력해주세요."));
      } else {
        toast.error(err.message || t("회원가입 중 오류가 발생했습니다."));
      }

      if (authCreated && auth.currentUser) {
        await auth.currentUser.delete().catch(() => {});
      }
    } finally {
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
    inviteCode,
    setInviteCode,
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
