"use client";

import { useState } from "react";
import { auth } from "@/lib/firebase";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { Users, LogOut } from "lucide-react";
import { signOut } from "firebase/auth";
import { useLanguage } from "@/contexts/LanguageContext";
import RegisterTermsSection from "@/app/[lang]/register/components/RegisterTermsSection";
import PolicyModal, { PolicyType } from "@/components/PolicyModal";

export default function JoinCompanyContent() {
  const { t } = useLanguage();
  const [company_code, setCompany_code] = useState("");
  const [loading, setLoading] = useState(false);
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [agreePrivacy, setAgreePrivacy] = useState(false);
  const [agreeMarketing, setAgreeMarketing] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalType, setModalType] = useState<PolicyType>('terms');
  const router = useRouter();
  const { currentUser } = useAuth();

  const handleOpenPolicyModal = (type: PolicyType) => {
    setModalType(type);
    setIsModalOpen(true);
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      toast.error("인증 정보가 없습니다.");
      return;
    }

    if (!agreeTerms || !agreePrivacy) {
      toast.error(t('필수 약관에 동의해주세요.'));
      return;
    }

    setLoading(true);
    try {
      const token = await currentUser.getIdToken();
      const res = await fetch("/api/companies/join", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          // eslint-disable-next-line no-restricted-syntax -- API 요청 바디 기존 키 companyCode
          companyCode: company_code,
          agreeTerms,
          agreePrivacy,
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "회사 합류에 실패했습니다.");
      }

      toast.success(`${data.companyName || '회사'}에 합류되었습니다! 환영합니다!`);
      router.push("/");

    } catch (error: any) {
      console.error(error);
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
  };

  const handleCreatePersonalWorkspace = async () => {
    if (!currentUser) return;

    if (!agreeTerms || !agreePrivacy) {
      toast.error(t('필수 약관에 동의해주세요.'));
      return;
    }
    
    setLoading(true);
    try {
      const token = await currentUser.getIdToken();
      const res = await fetch("/api/companies/create-personal", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          agreeTerms,
          agreePrivacy,
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "개인 워크스페이스 생성에 실패했습니다.");
      }

      toast.success("개인 워크스페이스가 생성되었습니다.");
      router.push("/");
    } catch (error: any) {
      console.error(error);
      toast.error(error.message);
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
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">{t('소속 확인 필요')}</h1>
          <p className="text-neutral-500 text-sm mt-2 text-center leading-relaxed">
            {t('현재 소속된 회사가 없습니다.')}<br/>
            {t('(권한이 만료되었거나 제외되었습니다)')}<br/>
            {t('초대받은 회사 코드를 입력해주세요.')}</p>
        </div>

        <form onSubmit={handleJoin} className="space-y-4">
          <div>
            <label htmlFor="join-company-code" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
              {t('회사 식별 코드 (8자리)')}</label>
            <input
              id="join-company-code"
              type="text"
              required
              maxLength={8}
              value={company_code}
              onChange={(e) => setCompany_code(e.target.value.toUpperCase())}
              className="w-full p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono text-center tracking-widest uppercase transition-shadow"
              placeholder="X7A9B2D4"
            />
          </div>

          <RegisterTermsSection
            agreeTerms={agreeTerms}
            setAgreeTerms={setAgreeTerms}
            agreePrivacy={agreePrivacy}
            setAgreePrivacy={setAgreePrivacy}
            agreeMarketing={agreeMarketing}
            setAgreeMarketing={setAgreeMarketing}
            onOpenPolicyModal={handleOpenPolicyModal}
          />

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
              {t('개인용으로 시작')}</button>
            <button
              type="button"
              onClick={handleLogout}
              className="flex-none p-3 text-red-600 bg-red-50 hover:bg-red-100 dark:bg-red-900/20 dark:hover:bg-red-900/40 rounded-xl transition-colors"
              title={t('로그아웃')}
            >
              <LogOut className="w-6 h-6" />
            </button>
          </div>
        </form>
      </div>

      <PolicyModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} type={modalType} />
    </main>
  );
}
