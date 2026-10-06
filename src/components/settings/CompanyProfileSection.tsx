"use client";

import React, { useState, useRef, useEffect } from "react";
import { Building2, Upload, Stamp, Trash2, Save, Loader2 } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useCompanyProfile } from "@/hooks/settings/useCompanyProfile";
import DigitalStampUploaderModal from "@/components/user/DigitalStampUploaderModal";
import PolicyModal from "@/components/PolicyModal";
import { toKstDateString } from "@/lib/kst";
import { db } from "@/lib/firebase";
import { doc, getDoc } from "firebase/firestore";
import {
  formatBizNo,
  getBase64ByteLength,
  MAX_IMAGE_BYTES,
  resizeImageToDataUrl,
} from "@/lib/company/companyProfile";
import { toast } from "sonner";

export default function CompanyProfileSection({ appUser }: { appUser?: { role?: string; rank?: string } | null }) {
  const { t } = useLanguage();
  const { profile, setProfile, loading, saving, canEdit, saveProfile } = useCompanyProfile(appUser || undefined);
  const [isStampOpen, setIsStampOpen] = useState(false);
  const [isDpaOpen, setIsDpaOpen] = useState(false);
  const [dpaInfo, setDpaInfo] = useState<{ agreedAt?: any; version?: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!appUser) return;
    const u = appUser as any;
    if (u.dpa_agreed_at) return setDpaInfo({ agreedAt: u.dpa_agreed_at, version: u.dpa_version });
    if (u.company_code && db) {
      getDoc(doc(db, "Companies", u.company_code)).then((s) => {
        if (s.exists() && s.data()?.dpa_agreed_at) setDpaInfo({ agreedAt: s.data().dpa_agreed_at, version: s.data().dpa_version });
      }).catch(() => {});
    }
  }, [appUser]);

  const formatDpaDate = (val: any): string => {
    if (!val) return "";
    const d = typeof val?.toDate === "function" ? val.toDate() : new Date(val);
    return isNaN(d.getTime()) ? "" : toKstDateString(d);
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const resized = await resizeImageToDataUrl(file);
      const b64 = resized.split(";base64,")[1] || "";
      if (getBase64ByteLength(b64) > MAX_IMAGE_BYTES) return toast.error(t("로고 이미지 용량이 200KB를 초과합니다."));
      setProfile((prev) => ({ ...prev, logo_data_url: resized }));
    } catch {
      toast.error(t("이미지 처리에 실패했습니다."));
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile.company_name.trim()) return toast.error(t("회사명을 입력해주세요."));
    await saveProfile(profile);
  };

  if (loading) {
    return (
      <section className="bg-white dark:bg-neutral-900 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm flex items-center justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-neutral-400" />
      </section>
    );
  }

  const inputFields = [
    { key: "company_name" as const, label: t("회사명"), required: true, max: 60, ph: t("예: 주식회사 코빌원") },
    { key: "biz_no" as const, label: t("사업자등록번호"), ph: "000-00-00000", format: formatBizNo },
    { key: "ceo_name" as const, label: t("대표자명"), max: 30, ph: t("대표자 성명") },
    { key: "phone" as const, label: t("대표 전화번호"), max: 30, ph: "02-0000-0000" },
    { key: "email" as const, label: t("대표 이메일"), type: "email", ph: "contact@company.com" },
    { key: "address" as const, label: t("사업장 주소"), max: 120, ph: t("사업장 소재지 주소") },
  ];

  return (
    <section className="bg-white dark:bg-neutral-900 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-neutral-100 dark:border-neutral-800 gap-2 mb-6">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2 text-neutral-900 dark:text-white">
            <Building2 className="w-5 h-5 text-blue-500" />
            {t("문서용 회사 정보 설정")}
          </h2>
          <p className="text-xs text-neutral-500 mt-1">
            {t("거래명세표, 견적서, 발주서, 성적서, 작업지시서 등 인쇄·PDF 문서 머리에 표시되는 공식 회사 정보입니다.")}
          </p>
          <div className="flex flex-wrap items-center gap-2 mt-2 text-xs">
            <button type="button" onClick={() => setIsDpaOpen(true)} className="text-blue-600 dark:text-blue-400 hover:underline font-medium">
              {t("처리위탁 약정서 보기")}
            </button>
            {dpaInfo?.agreedAt && (
              <span className="text-neutral-500 dark:text-neutral-400">
                {t("동의일")}: {formatDpaDate(dpaInfo.agreedAt)} ({t("버전")} {dpaInfo.version || "2026-10-06"})
              </span>
            )}
          </div>
        </div>
        {!canEdit && (
          <span className="text-xs bg-neutral-100 dark:bg-neutral-800 text-neutral-500 px-3 py-1 rounded-full self-start">
            {t("읽기 전용 (관리자·대표 전용)")}
          </span>
        )}
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {inputFields.map((f) => (
            <div key={f.key}>
              <label className="text-xs font-bold text-neutral-600 dark:text-neutral-400 block mb-1">
                {f.label} {f.required && <span className="text-rose-500">*</span>}
              </label>
              <input
                type={f.type || "text"} disabled={!canEdit} maxLength={f.max}
                value={f.format ? f.format(profile[f.key]) : profile[f.key] || ""}
                onChange={(e) => setProfile((p) => ({ ...p, [f.key]: e.target.value }))}
                placeholder={f.ph}
                className="w-full px-3 py-2 text-sm rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 disabled:opacity-60"
              />
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
          <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold text-neutral-700 dark:text-neutral-300">{t("회사 로고 (문서용)")}</span>
              {canEdit && profile.logo_data_url && (
                <button type="button" onClick={() => setProfile((p) => ({ ...p, logo_data_url: "" }))} className="text-xs text-rose-500 flex items-center gap-1">
                  <Trash2 className="w-3.5 h-3.5" /> {t("삭제")}
                </button>
              )}
            </div>
            <div className="flex items-center gap-4">
              <div className="w-24 h-16 rounded-lg border border-dashed border-neutral-300 dark:border-neutral-700 flex items-center justify-center bg-white dark:bg-neutral-900 overflow-hidden">
                {profile.logo_data_url ? <img src={profile.logo_data_url} alt="Logo" className="max-h-full max-w-full object-contain" /> : <span className="text-[10px] text-neutral-400">{t("로고 없음")}</span>}
              </div>
              {canEdit && (
                <div>
                  <input type="file" ref={fileInputRef} accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleLogoUpload} />
                  <button type="button" onClick={() => fileInputRef.current?.click()} className="px-3 py-1.5 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg text-xs font-bold flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" /> {t("로고 업로드")}
                  </button>
                  <span className="text-[10px] text-neutral-400 block mt-1">{t("최대 400px 축소, 200KB 이하")}</span>
                </div>
              )}
            </div>
          </div>

          <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold text-neutral-700 dark:text-neutral-300">{t("법인 직인 / 인감")}</span>
              {canEdit && profile.seal_data_url && (
                <button type="button" onClick={() => setProfile((p) => ({ ...p, seal_data_url: "" }))} className="text-xs text-rose-500 flex items-center gap-1">
                  <Trash2 className="w-3.5 h-3.5" /> {t("삭제")}
                </button>
              )}
            </div>
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-lg border border-dashed border-neutral-300 dark:border-neutral-700 flex items-center justify-center bg-white dark:bg-neutral-900 overflow-hidden">
                {profile.seal_data_url ? <img src={profile.seal_data_url} alt="Seal" className="max-h-full max-w-full object-contain" /> : <span className="text-[10px] text-neutral-400">{t("(인)")}</span>}
              </div>
              {canEdit && (
                <div>
                  <button type="button" onClick={() => setIsStampOpen(true)} className="px-3 py-1.5 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg text-xs font-bold flex items-center gap-1.5">
                    <Stamp className="w-3.5 h-3.5" /> {t("직인 등록 / 변경")}
                  </button>
                  <span className="text-[10px] text-neutral-400 block mt-1">{t("누끼 배경 제거 및 자동 생성 지원")}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {canEdit && (
          <div className="flex justify-end pt-2">
            <button type="submit" disabled={saving} className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold text-xs flex items-center gap-2 transition disabled:opacity-50">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              {saving ? t("저장 중...") : t("회사 문서 정보 저장")}
            </button>
          </div>
        )}
      </form>

      <DigitalStampUploaderModal
        isOpen={isStampOpen} onClose={() => setIsStampOpen(false)} targetName={profile.company_name || t("회사")} isCorporate={true}
        onSaveStamp={(url) => { setProfile((p) => ({ ...p, seal_data_url: url })); setIsStampOpen(false); toast.success(t("법인 직인이 등록되었습니다. 저장 버튼을 눌러 적용하세요.")); }}
      />
      <PolicyModal isOpen={isDpaOpen} onClose={() => setIsDpaOpen(false)} type="dpa" />
    </section>
  );
}
