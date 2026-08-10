 "use client";

import { useState, useEffect } from "react";
import { collection, onSnapshot, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { Check, X, FileText, Calendar, DollarSign, Clock } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { QuotationTemplate } from "@/components/QuotationTemplate";

interface Estimate {
  id: string;
  estimate_number: string;
  client_id: string;
  client_name: string;
  total_amount: number;
  expiry_date: string;
  status: "DRAFT" | "ACCEPTED" | "EXPIRED";
  memo?: string;
}

interface EstimateItem {
  id: string;
  item_name: string;
  qty: number;
  estimated_price: number;
}

export default function CustomerEstimatesPage() {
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
    const unsub = onSnapshot(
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
        toast.success("견적서 승인 및 수주 변환이 완료되었습니다.");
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
        <h2 className="text-2xl font-bold text-slate-800 dark:text-white">{t('수신 견적서 함')}</h2>
        <p className="text-sm text-slate-400 mt-1">
          {t('거래 본부로부터 수신한 단가 견적을 검토하고 승인하여 수주로 전환합니다.')}</p>
      </div>

      {loading ? (
        <div className="text-center py-12 text-slate-400">{t('견적 목록을 로딩 중입니다...')}</div>
      ) : (
        <div className="bg-white dark:bg-slate-900 rounded-[24px] border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
          <table className="w-full text-left text-sm text-slate-600 dark:text-slate-300">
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

          {estimates.length === 0 && (
            <div className="text-center py-20 text-slate-400">
              {t('수신된 견적서 이력이 존재하지 않습니다.')}</div>
          )}
        </div>
      )}

      {/* 견적 상세 정보 팝업 모달 */}
      {selectedEstimate && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-[32px] border border-white/20 shadow-2xl w-full max-w-xl p-6 relative overflow-hidden transition-all scale-100">
            <button 
              onClick={() => setSelectedEstimate(null)}
              className="absolute top-4 right-4 p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full"
            >
              <X className="w-5 h-5 text-slate-400" />
            </button>

            <div className="flex items-center space-x-3 mb-6">
              <FileText className="w-6 h-6 text-indigo-500" />
              <div>
                <h3 className="text-lg font-bold text-slate-800 dark:text-white">{t('견적서 상세검토')}</h3>
                <span className="text-xs text-slate-400 font-mono">{selectedEstimate.estimate_number}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 mb-6 text-sm">
              <div className="p-3 bg-slate-50 dark:bg-slate-800/40 rounded-2xl">
                <span className="text-xs text-slate-400 block mb-1">{t('총 견적 금액')}</span>
                <span className="font-bold text-lg text-indigo-600 dark:text-indigo-400">
                  {formatCurrency(selectedEstimate.total_amount)}</span>
              </div>
              <div className="p-3 bg-slate-50 dark:bg-slate-800/40 rounded-2xl">
                <span className="text-xs text-slate-400 block mb-1">{t('만료 기한')}</span>
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  {selectedEstimate.expiry_date}
                </span>
              </div>
            </div>

            {/* 품목 명세 */}
            <div className="mb-6">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">{t('품목 세부 명세')}</h4>
              {modalLoading ? (
                <div className="text-center py-4 text-xs text-slate-400">{t('자재 내역 쿼리 중...')}</div>
              ) : (
                <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                  {detailItems.map((item) => (
                    <div key={item.id} className="flex justify-between items-center p-2.5 bg-slate-50/50 dark:bg-slate-800/20 rounded-xl text-sm">
                      <div>
                        <div className="font-semibold text-slate-700 dark:text-slate-200">{item.item_name}</div>
                        <div className="text-xs text-slate-400">{t('수량:')}{item.qty}{t('개')}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-bold text-slate-800 dark:text-slate-100">{formatCurrency((item.qty * item.estimated_price))}</div>
                        <div className="text-[10px] text-slate-400">{t('단가:')}{formatCurrency(item.estimated_price)}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {selectedEstimate.memo && (
              <div className="p-3 bg-indigo-50/30 dark:bg-indigo-950/10 border border-indigo-100/30 rounded-2xl text-xs text-slate-500 mb-6">
                <strong>{t('비고:')}</strong> {selectedEstimate.memo}
              </div>
            )}

            {/* 제어 버튼 */}
            <div className="flex space-x-3">
              <button
                onClick={() => {
                  setIsPrintingQuotation(true);
                  setTimeout(() => { window.print(); }, 300);
                }}
                className="flex-1 py-3 bg-neutral-800 hover:bg-neutral-900 text-white rounded-xl font-bold transition-colors flex items-center justify-center gap-2"
              >
                <FileText className="w-4 h-4" />
                <span>{t('견적서 인쇄')}</span>
              </button>

              {selectedEstimate.status !== "ACCEPTED" ? (
                <button
                  onClick={() => handleAccept(selectedEstimate.id)}
                  className="flex-1 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold flex items-center justify-center space-x-1.5 shadow-md shadow-indigo-600/15 transition-colors"
                >
                  <Check className="w-5 h-5" />
                  <span>{t('수주 승인')}</span>
                </button>
              ) : (
                <div className="flex-1 text-center py-3 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold text-sm rounded-xl border border-emerald-100 dark:border-emerald-500/20">
                  {t('수주 승인 완료')}
                </div>
              )}
            </div>

            {isPrintingQuotation && (
              <QuotationTemplate
                companyName={selectedEstimate.client_name || appUser?.company_name || '거래처'}
                selectedModules={detailItems.length > 0 ? detailItems.map(i => ({ name: i.item_name, price: i.qty * i.estimated_price })) : [{ name: '기본 견적 품목', price: selectedEstimate.total_amount }]}
                basePrice={selectedEstimate.total_amount}
                discountAmount={0}
                finalPrice={selectedEstimate.total_amount}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
