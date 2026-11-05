 "use client";

import { useState, useEffect } from "react";
import { collection, onSnapshot, query, collectionGroup, where, limit } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { useLocalizedRouter } from "@/hooks/useLocalizedRouter";
import { Plus, ClipboardList, CheckCircle2, Package, AlertTriangle, ExternalLink } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { subscribeScoped } from "@/lib/branch/clientScope";

interface InboundLog {
  id: string;
  order_number: string;
  inspect_date: string;
  status: string;
}

interface ItemSummary {
  id: string;
  item_name: string;
  quantity: number;
  safety_stock: number;
}

export default function InboundContent() {
    const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const router = useLocalizedRouter();

  const [logs, setLogs] = useState<InboundLog[]>([]);
  const [items, setItems] = useState<ItemSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const cc = appUser?.company_code;
    if (!cc) return;

    // 1. 입고 검수 완료 로그 실시간 조회 (onSnapshot)
    const unsubLogs = subscribeScoped(
      collection(db, "Companies", cc, "InboundOrders"),
      (snap) => {
        setLogs(snap.docs.map(doc => ({ id: doc.id, ...doc.data() as any })));
        setLoading(false);
      },
      (err) => {
        console.error("입고 로그 로드 에러:", err);
        setLoading(false);
      }
    );

    // 2. 실시간 재고(자재) 상태 로드 (onSnapshot)
    const qItems = query(collectionGroup(db, 'Items'), where('company_code', '==', cc), limit(300));
    const unsubItems = onSnapshot(
      qItems,
      (snap) => {
        setItems(snap.docs.filter((d) => d.ref.path.includes('/Lists/') && d.data().is_deleted !== true).map(doc => ({ id: doc.id, ...doc.data() as any })));
      },
      (err) => {
        console.error("재고 상태 로드 에러:", err);
      }
    );

    return () => {
      unsubLogs();
      unsubItems();
    };
  }, [appUser]);

  return (
    <div className="p-8 max-w-6xl mx-auto space-y-6 text-slate-800 dark:text-white">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold">{t('지점 입고 및 검수 현황')}</h2>
          <p className="text-sm text-slate-400 mt-1">
            {t('창고로 입고 완료된 내역과 자재별 실시간 재고 갱신 정합성을 모니터링합니다.')}</p>
        </div>
        <button
          onClick={() => router.push("/orders/inbound/inspect")}
          className="flex items-center space-x-1.5 px-5 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold shadow-md shadow-indigo-600/15 transition-colors"
        >
          <Plus className="w-5 h-5" />
          <span>{t('신규 검수 등록')}</span>
        </button>
      </div>

      {/* 요약 현황 그리드 */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="p-5 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-[24px] shadow-sm flex items-center space-x-4">
          <div className="p-3 bg-indigo-50 dark:bg-indigo-950/20 rounded-xl text-indigo-500">
            <ClipboardList className="w-6 h-6" />
          </div>
          <div>
            <span className="text-xs text-slate-400">{t('누적 입고 검수 건수')}</span>
            <div className="text-xl font-bold font-mono mt-0.5">{logs.length}{t('건')}</div>
          </div>
        </div>

        <div className="p-5 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-[24px] shadow-sm flex items-center space-x-4">
          <div className="p-3 bg-emerald-50 dark:bg-emerald-950/20 rounded-xl text-emerald-500">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div>
            <span className="text-xs text-slate-400">{t('안전재고 확보 품목')}</span>
            <div className="text-xl font-bold font-mono mt-0.5">
              {items.filter(it => Number(it.quantity || 0) >= Number(it.safety_stock || 0)).length}{t('종 /')}{items.length}{t('종')}</div>
          </div>
        </div>

        <div className="p-5 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-[24px] shadow-sm flex items-center space-x-4">
          <div className="p-3 bg-rose-50 dark:bg-rose-950/20 rounded-xl text-rose-500">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div>
            <span className="text-xs text-slate-400">{t('안전재고 미달 품목 (경고)')}</span>
            <div className="text-xl font-bold font-mono text-rose-500 mt-0.5">
              {items.filter(it => Number(it.quantity || 0) < Number(it.safety_stock || 0)).length}{t('종')}</div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* 입고 로그 목록 */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-[24px] shadow-sm p-6 space-y-4">
          <h3 className="text-lg font-bold">{t('입고 검하 로그')}</h3>
          {loading ? (
            <div className="text-center py-12 text-slate-400">{t('로그를 가져오는 중입니다...')}</div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-100 dark:border-slate-800">
              <table className="w-full min-w-[500px] text-left text-sm text-slate-600 dark:text-slate-300">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 text-slate-400 dark:text-slate-500 font-semibold">
                    <th className="px-4 py-3">{t('발주서 번호')}</th>
                    <th className="px-4 py-3">{t('검수 일자')}</th>
                    <th className="px-4 py-3">{t('상태')}</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log) => (
                    <tr key={log.id} className="border-b border-slate-50 dark:border-slate-800/50">
                      <td className="px-4 py-3 font-mono font-semibold text-slate-800 dark:text-slate-100">{log.order_number}</td>
                      <td className="px-4 py-3">{new Date(log.inspect_date).toLocaleString(undefined, { timeZone: 'Asia/Seoul' })}</td>
                      <td className="px-4 py-3">
                        <span className="text-emerald-500 font-semibold text-xs flex items-center space-x-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{t('입고 완료')}</span>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {logs.length === 0 && (
                <div className="text-center py-12 text-slate-400">{t('입고 검수 로그가 없습니다.')}</div>
              )}
            </div>
          )}
        </div>

        {/* 실시간 재고 갱신 대시보드 */}
        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-[24px] shadow-sm p-6 space-y-4">
          <h3 className="text-lg font-bold flex items-center space-x-1.5">
            <Package className="w-5 h-5 text-indigo-500" />
            <span>{t('실시간 창고 재고')}</span>
          </h3>
          <div className="space-y-3 max-h-[300px] overflow-y-auto pr-1">
            {items.map((item) => {
              const isWarning = Number(item.quantity || 0) < Number(item.safety_stock || 0);
              return (
                <div key={item.id} className="p-3 bg-slate-50 dark:bg-slate-800/30 rounded-xl flex justify-between items-center text-sm border border-slate-50 dark:border-slate-800/50">
                  <div>
                    <div className="font-semibold text-slate-700 dark:text-slate-200">{item.item_name}</div>
                    <span className="text-[10px] text-slate-400">{t('안전재고:')}{item.safety_stock}{t('개')}</span>
                  </div>
                  <div className="text-right">
                    <span className={`font-bold text-base ${isWarning ? "text-rose-500" : "text-slate-800 dark:text-slate-100"}`}>
                      {item.quantity || 0}{t('개')}</span>
                    {isWarning && (
                      <span className="block text-[9px] text-rose-400 font-semibold">{t('보충 요망')}</span>
                    )}
                  </div>
                </div>
              );
            })}
            {items.length === 0 && (
              <div className="text-center py-12 text-slate-400">{t('창고에 등록된 품목이 없습니다.')}</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
