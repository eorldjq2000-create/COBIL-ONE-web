"use client";

import React, { useEffect, useState } from "react";
import { formatBizNo, DocumentProfile } from "@/lib/company/companyProfile";
import CompanySealBox from "./CompanySealBox";
import { useLanguage } from "@/contexts/LanguageContext";
import { v2AuthFetch } from "@/lib/v2/authFetch";

let cachedProfile: DocumentProfile | null = null;
let fetchPromise: Promise<DocumentProfile | null> | null = null;

export function resetDocumentProfileCacheForTest(): void {
  cachedProfile = null;
  fetchPromise = null;
}

export async function fetchDocumentProfileCached(): Promise<DocumentProfile | null> {
  if (cachedProfile) return cachedProfile;
  if (fetchPromise) return fetchPromise;
  fetchPromise = v2AuthFetch("/api/v2/me")
    .then(async (res) => {
      if (!res.ok) return null;
      const data = await res.json();
      const meProfile = data?.profile;
      const comp = meProfile?.company || data?.company;
      const settings = meProfile?.settings || data?.settings;
      if (!comp && !settings && !data?.company_name) return null;
      const profile: DocumentProfile = {
        company_name: comp?.name || data?.company_name || "",
        biz_no: comp?.biz_no || comp?.code || data?.biz_no,
        ceo_name: comp?.ceo_name || data?.ceo_name,
        address: comp?.address || data?.address,
        phone: comp?.phone || data?.phone,
        email: comp?.email || data?.email,
        logo_data_url: settings?.company_logo || data?.logo_data_url,
        seal_data_url: settings?.stamp_url || data?.seal_data_url,
      };
      cachedProfile = profile;
      return cachedProfile;
    })
    .catch(() => null)
    .finally(() => {
      fetchPromise = null;
    });
  return fetchPromise;
}

interface DocumentCompanyHeaderProps {
  appUser?: { company_name?: string | null } | null;
  title?: string;
  className?: string;
  extraChildren?: React.ReactNode;
  showSeal?: boolean;
  layout?: "box" | "banner";
}

export default function DocumentCompanyHeader({
  appUser,
  title,
  className = "",
  extraChildren,
  showSeal = false,
  layout = "box",
}: DocumentCompanyHeaderProps) {
  const { t } = useLanguage();
  const [profile, setProfile] = useState<DocumentProfile | null>(cachedProfile);

  useEffect(() => {
    fetchDocumentProfileCached().then((p) => {
      if (p) setProfile(p);
    });
  }, []);

  const companyName = profile?.company_name || appUser?.company_name || "";

  if (layout === "banner") {
    return (
      <div
        className={`flex items-center justify-between pb-3 mb-4 border-b border-neutral-200 dark:border-neutral-800 text-xs ${className}`}
      >
        <div className="flex items-center gap-3">
          {profile?.logo_data_url && (
            <img
              src={profile.logo_data_url}
              alt={t('회사 로고')}
              className="max-h-8 max-w-24 object-contain"
            />
          )}
          <div>
            {companyName && (
              <div className="font-bold text-sm text-neutral-900 dark:text-white">
                {companyName}
              </div>
            )}
            <div className="flex flex-wrap gap-x-3 text-[11px] text-neutral-500">
              {profile?.biz_no && (
                <span>
                  {t("사업자번호")}: {formatBizNo(profile.biz_no)}
                </span>
              )}
              {profile?.ceo_name && (
                <span>
                  {t("대표자")}: {profile.ceo_name}
                </span>
              )}
              {profile?.phone && (
                <span>
                  {t("연락처")}: {profile.phone}
                </span>
              )}
            </div>
            {profile?.address && (
              <div className="text-[10px] text-neutral-400 mt-0.5">
                {profile.address}
              </div>
            )}
          </div>
        </div>
        {showSeal && (
          <CompanySealBox sealUrl={profile?.seal_data_url} size={44} />
        )}
      </div>
    );
  }

  return (
    <div
      className={`border border-neutral-300 p-3 rounded text-xs bg-white dark:bg-neutral-900 ${className}`}
    >
      {title && (
        <h4 className="font-bold border-b border-neutral-200 pb-1 mb-2 text-blue-900 flex justify-between items-center">
          <span>{title}</span>
          {profile?.logo_data_url && (
            <img
              src={profile.logo_data_url}
              alt={t('회사 로고')}
              className="max-h-5 max-w-20 object-contain"
            />
          )}
        </h4>
      )}
      <div className="flex justify-between items-start">
        <div className="space-y-0.5 flex-1">
          {companyName && (
            <p className="font-bold text-sm mb-1">{companyName}</p>
          )}
          {profile?.biz_no && (
            <p>
              {t("사업자번호")}: {formatBizNo(profile.biz_no)}
            </p>
          )}
          {profile?.ceo_name && (
            <p>
              {t("대표자")}: {profile.ceo_name}
            </p>
          )}
          {profile?.phone && (
            <p>
              {t("연락처")}: {profile.phone}
            </p>
          )}
          {profile?.address && (
            <p>
              {t("주소")}: {profile.address}
            </p>
          )}
          {extraChildren}
        </div>
        {showSeal && (
          <div className="ml-2 flex-shrink-0 self-center">
            <CompanySealBox sealUrl={profile?.seal_data_url} size={44} />
          </div>
        )}
      </div>
    </div>
  );
}
