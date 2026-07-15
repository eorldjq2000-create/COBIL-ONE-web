 "use client";

import { useState, useEffect } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { ShipmentTracker } from "@/components/dashboard/ShipmentTracker";
import { Plus, X, Truck, Calendar, User, MapPin } from "lucide-react";
import { useRouter } from "next/navigation";

interface StatusHistoryEntry {
  status: string;
  updated_at: string;
  processor_id: string;
  details?: string;
}

interface Shipment {
  id: string;
  order_number: string;
  carrier: string;
  invoice_no: string;
  bin_location_code: string;
  status: string;
  status_history: StatusHistoryEntry[];
}

export default function CustomerShipmentsPage() {
  const { appUser } = useAuth();
  const router = useRouter();
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [loading, setLoading] = useState(true);

  // 모달 추적 상태
  const [selectedShipment, setSelectedShipment] = useState<Shipment | null>(null);

  useEffect(() => {
    const cc = appUser?.company_code;
    if (!cc) return;

    // 실시간 출하 목록 동기화
    const unsub = onSnapshot(
      collection(db, "Companies", cc, "Shipments"),
      (snap) => {
        const list = snap.docs.map(doc => ({ id: doc.id, ...doc.data() as any }));
        setShipments(list);
        setLoading(false);
      },
      (err) => {
        console.error("출하 목록 로드 실패:", err);
        setLoading(false);
      }
    );

    return () => unsub();
  }, [appUser]);

  return (
    <div className="p-8 max-w-6xl mx-auto space-y-6 text-slate-800 dark:text-white">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold">출하 및 배송 지시 대장</h2>
          <p className="text-sm text-slate-400 mt-1">
            출하된 송장의 실시간 배송 추적 상태 및 담당자 타임라인 이력을 조회합니다.
          </p>
        </div>
        <button
          onClick={() => router.push("/orders/shipments/new")}
          className="flex items-center space-x-1.5 px-5 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold shadow-md shadow-indigo-600/15 transition-colors"
        >
          <Plus className="w-5 h-5" />
          <span>신규 출고 지시</span>
        </button>
      </div>

      {loading ? (
        <div className="text-center py-12 text-slate-400">출하 대장을 로딩 중입니다...</div>
      ) : (
        <div className="bg-white dark:bg-slate-900 rounded-[24px] border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
          <table className="w-full text-left text-sm text-slate-600 dark:text-slate-300">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-100 dark:border-slate-800 text-slate-400 dark:text-slate-500 font-semibold">
                <th className="px-6 py-4">출하 송장 ID</th>
                <th className="px-6 py-4">수주서 번호</th>
                <th className="px-6 py-4">배송 택배사</th>
                <th className="px-6 py-4">운송장 번호</th>
                <th className="px-6 py-4">현재 상태</th>
              </tr>
            </thead>
            <tbody>
              {shipments.map((s) => {
                const currentStatus = s.status_history?.[s.status_history.length - 1]?.status || "READY";
                return (
                  <tr 
                    key={s.id} 
                    onClick={() => setSelectedShipment(s)}
                    className="border-b border-slate-50 dark:border-slate-800 hover:bg-slate-50/50 dark:hover:bg-slate-800/30 cursor-pointer transition-colors"
                  >
                    <td className="px-6 py-4 font-mono font-semibold text-slate-800 dark:text-slate-100">{s.id.slice(0, 8).toUpperCase()}</td>
                    <td className="px-6 py-4 font-mono">{s.order_number}</td>
                    <td className="px-6 py-4">{s.carrier || "미지정"}</td>
                    <td className="px-6 py-4 font-mono">{s.invoice_no}</td>
                    <td className="px-6 py-4">
                      <span className={`px-2.5 py-1 text-xs font-semibold rounded-full border ${
                        currentStatus === "DELIVERED"
                          ? "bg-emerald-50 text-emerald-600 border-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20"
                          : "bg-indigo-50 text-indigo-600 border-indigo-100 dark:bg-indigo-500/10 dark:text-indigo-400 dark:border-indigo-500/20"
                      }`}>
                        {currentStatus === "DELIVERED" ? "배송 완료" : "배송 진행중"}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {shipments.length === 0 && (
            <div className="text-center py-20 text-slate-400">
              진행 중인 출하 및 배송 거래 내역이 존재하지 않습니다.
            </div>
          )}
        </div>
      )}

      {/* 배송 상태 추적 모달 오버레이 */}
      {selectedShipment && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white/80 dark:bg-slate-900/80 rounded-[32px] border border-white/20 shadow-2xl w-full max-w-2xl relative overflow-hidden transition-all scale-100">
            <button 
              className="absolute top-4 right-4 p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full z-50"
              onClick={() => setSelectedShipment(null)}
            >
              <X className="w-5 h-5 text-slate-400" />
            </button>

            {/* ShipmentTracker 마운트 */}
            <ShipmentTracker 
              shipmentId={selectedShipment.invoice_no}
              statusHistory={selectedShipment.status_history || []}
            />
          </div>
        </div>
      )}
    </div>
  );
}
