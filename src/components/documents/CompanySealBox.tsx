"use client";

import React, { useEffect, useState } from "react";
import { fetchDocumentProfileCached } from "./DocumentCompanyHeader";
import { useLanguage } from "@/contexts/LanguageContext";

interface CompanySealBoxProps {
  sealUrl?: string | null;
  size?: number;
  className?: string;
}

export default function CompanySealBox({
  sealUrl,
  size = 48,
  className = "",
}: CompanySealBoxProps) {
  const { t } = useLanguage();
  const [url, setUrl] = useState<string | null>(sealUrl || null);

  useEffect(() => {
    if (sealUrl !== undefined) {
      setUrl(sealUrl);
      return;
    }
    fetchDocumentProfileCached().then((prof) => {
      if (prof?.seal_data_url) {
        setUrl(prof.seal_data_url);
      }
    });
  }, [sealUrl]);

  return (
    <div
      style={{ width: size, height: size }}
      className={`inline-flex items-center justify-center rounded border border-neutral-300 dark:border-neutral-700 bg-white text-neutral-400 select-none overflow-hidden ${className}`}
    >
      {url ? (
        <img
          src={url}
          alt={t('회사 직인')}
          className="w-full h-full object-contain"
        />
      ) : (
        <span className="text-xs font-bold text-neutral-400">(인)</span>
      )}
    </div>
  );
}
