"use client";

import React, { useState, useEffect } from "react";
import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import { Estimate, EstimateItem } from "../types";
import { EstimateDetailModal } from "./EstimateDetailModal";
import { subscribeScoped } from "@/lib/branch/clientScope";

export default function EstimatesContent() {
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const [estimates, setEstimates] = useState<Estimate[]>([]);
  const [loading, setLoading] = useState(true);

  // 모달 상태
  const [selectedEstimate, setSelectedEstimate] = useState<Estimate | null>(null);
  const [detailItems, setDetailItems] = useState<EstimateItem[]>([]);
  const [modalLoading, setModalLoading] = useState(false);
  const [isPrintingQuotation, setIsPrintingQuotation] = useState(false);

  useEffect(() => {
    const cc = appUser?.company_code;
    if (!cc) return;

    // 1. 실시간 견적서 목록 로드 (onSnapshot 연동)
    const unsub = subscribeScoped(
      collection(db, "Companies", cc, "Estimates"),
      (snap) => {
        const list = snap.docs.map(doc => ({ id: doc.id, ...doc.data() as any }));
        setEstimates(list);
        setLoading(false);
      },
      (err) => {
        console.error("견적 로드 에러:", err);
        setLoading(false);
      }
    );

    return () => unsub();
  }, [appUser]);

  const handleRowClick = async (est: Estimate) => {
    setSelectedEstimate(est);
    setModalLoading(true);
    setDetailItems([]);

    const cc = appUser?.company_code;
    if (!cc) return;

    try {
      // [서브컬렉션 조회]: 1MB 회피를 위해 쪼개둔 하위 Items를 실시간 API로 쿼리
      const snap = await getDocs(collection(db, "Companies", cc, "Estimates", est.id, "Items"));
      setDetailItems(snap.docs.map(d => ({ id: d.id, ...d.data() as any })));
    } catch (err) {
      toast.error("상세 품목 데이터를 불러오지 못했습니다.");
    } finally {
      setModalLoading(false);
    }
  };

  const handleAccept = async (estimateId: string) => {
    const token = localStorage.getItem("cobil_auth_token") || "";
    try {
      const res = await fetch("/api/scm", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          action: "ACCEPT_ESTIMATE",
          payload: { estimateId }
        })
      });

      if (res.ok) {
        toast.success(t('견적 승인 및 발주서 생성이 완료되었습니다.'));
        setSelectedEstimate(null);
      } else {
        const data = await res.json();
        toast.error(data.error || "승인 처리에 실패했습니다.");
      }
    } catch (err) {
      toast.error("서버 통신 실패");
    }
  };

  return (
    <div className="p-8 max-w-6xl mx-auto space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-800 dark:text-white">{t('공급업체 견적')}</h2>
        <p className="text-sm text-slate-400 mt-1">
          {t('공급업체에게 받은 단가 견적을 검토하고 승인하면 발주서가 만들어집니다.')}
        </p>
      </div>

      {loading ? (
        <div className="text-center py-12 text-slate-400">{t('견적 목록을 로딩 중입니다...')}</div>
      ) : (
        <div className="bg-white dark:bg-slate-900 rounded-[24px] border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[650px] text-left text-sm text-slate-600 dark:text-slate-300">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-100 dark:border-slate-800 text-slate-400 dark:text-slate-500 font-semibold">
                  <th className="px-6 py-4">{t('견적서 번호')}</th>
                  <th className="px-6 py-4">{t('거래처명')}</th>
                  <th className="px-6 py-4">{t('총액')}</th>
                  <th className="px-6 py-4">{t('만료 일자')}</th>
                  <th className="px-6 py-4">{t('상태')}</th>
                </tr>
              </thead>
              <tbody>
                {estimates.map((est) => (
                  <tr 
                    key={est.id} 
                    onClick={() => handleRowClick(est)}
                    className="border-b border-slate-50 dark:border-slate-800 hover:bg-slate-50/50 dark:hover:bg-slate-800/30 cursor-pointer transition-colors"
                  >
                    <td className="px-6 py-4 font-mono font-semibold text-slate-800 dark:text-slate-100">{est.estimate_number}</td>
                    <td className="px-6 py-4">{est.client_name}</td>
                    <td className="px-6 py-4 font-bold text-indigo-600 dark:text-indigo-400">{formatCurrency((est.total_amount || 0))}</td>
                    <td className="px-6 py-4">{est.expiry_date}</td>
                    <td className="px-6 py-4">
                      <span className={`px-2.5 py-1 text-xs font-semibold rounded-full border ${
                        est.status === "ACCEPTED"
                          ? "bg-emerald-50 text-emerald-600 border-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20"
                          : "bg-amber-50 text-amber-600 border-amber-100 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20"
                      }`}>
                        {est.status === "ACCEPTED" ? "승인 완료" : "검토 대기"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {estimates.length === 0 && (
            <div className="text-center py-20 text-slate-400">
              {t('수신된 견적서 이력이 존재하지 않습니다.')}
            </div>
          )}
        </div>
      )}

      {selectedEstimate && (
        <EstimateDetailModal
          selectedEstimate={selectedEstimate}
          onClose={() => setSelectedEstimate(null)}
          detailItems={detailItems}
          modalLoading={modalLoading}
          isPrintingQuotation={isPrintingQuotation}
          setIsPrintingQuotation={setIsPrintingQuotation}
          onAccept={handleAccept}
          companyName={appUser?.company_name || '거래처'}
        />
      )}
    </div>
  );
}
