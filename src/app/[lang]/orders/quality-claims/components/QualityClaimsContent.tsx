"use client";

import React, { useState } from "react";
import { useQualityClaims, QualityClaim } from "@/hooks/useQualityClaims";
import { Plus } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { QualityClaimsTable } from "../QualityClaimsTable";
import { ClaimDetailModal } from "../ClaimDetailModal";
import { NewClaimModal } from "../NewClaimModal";

export default function QualityClaimsContent() {
  const { t } = useLanguage();
  const { claims, loading, handleSubmitClaim, handleResolveClaim } = useQualityClaims();

  // 모달 상태
  const [selectedClaim, setSelectedClaim] = useState<QualityClaim | null>(null);
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);

  return (
    <div className="p-8 max-w-5xl mx-auto space-y-6 text-slate-800 dark:text-white">
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-bold">{t('품질 및 자재 클레임 관리')}</h2>
        <button
          onClick={() => setIsNewModalOpen(true)}
          className="flex items-center space-x-1.5 px-5 py-3 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold shadow-md shadow-rose-600/10 transition-colors"
        >
          <Plus className="w-5 h-5" />
          <span>{t('신규 클레임 접수')}</span>
        </button>
      </div>

      <QualityClaimsTable
        claims={claims}
        loading={loading}
        onSelectClaim={setSelectedClaim}
      />

      {/* 클레임 상세 및 판정 완료 모달 */}
      {selectedClaim && (
        <ClaimDetailModal
          selectedClaim={selectedClaim}
          onClose={() => setSelectedClaim(null)}
          onResolve={handleResolveClaim}
        />
      )}

      {/* 신규 클레임 등록 모달 */}
      <NewClaimModal
        isOpen={isNewModalOpen}
        onClose={() => setIsNewModalOpen(false)}
        onSubmit={handleSubmitClaim}
      />
    </div>
  );
}
