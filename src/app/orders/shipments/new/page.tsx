 "use client";

import { useShipmentCreator } from "@/hooks/useShipmentCreator";
import { ArrowLeft, Navigation, MapPin, Send, Truck } from "lucide-react";
import { useRouter } from "next/navigation";

export default function NewShipmentPage() {
  const router = useRouter();
  const {
    orders,
    selectedOrderId,
    pickingList,
    carrier,
    setCarrier,
    invoiceNo,
    setInvoiceNo,
    handleOrderChange,
    handleCreateShipment
  } = useShipmentCreator();

  return (
    <div className="p-8 max-w-5xl mx-auto space-y-6 text-slate-800 dark:text-white">
      <div className="flex items-center space-x-3">
        <button onClick={() => router.back()} className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full">
          <ArrowLeft className="w-5 h-5 text-slate-600 dark:text-slate-400" />
        </button>
        <h2 className="text-2xl font-bold">신규 출하 지시 및 피킹 등록</h2>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-[24px] border border-slate-100 dark:border-slate-800 p-6 shadow-sm space-y-6">
        <div className="grid grid-cols-3 gap-6">
          <div>
            <label className="block text-sm font-semibold text-slate-600 dark:text-slate-400 mb-2">출하 대상 수주서 선택</label>
            <select
              value={selectedOrderId}
              onChange={(e) => handleOrderChange(e.target.value)}
              className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-xl px-4 py-2.5 text-sm"
            >
              <option value="">출고 대기 중인 수주서를 선택하세요</option>
              {orders.map(o => (
                <option key={o.id} value={o.id}>{o.client_name} ({o.order_number})</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-600 dark:text-slate-400 mb-2">배송 택배사</label>
            <input
              type="text"
              value={carrier}
              onChange={(e) => setCarrier(e.target.value)}
              placeholder="예: CJ대한통운, 우체국 등"
              className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-xl px-4 py-2.5 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-600 dark:text-slate-400 mb-2">운송장 번호</label>
            <input
              type="text"
              value={invoiceNo}
              onChange={(e) => setInvoiceNo(e.target.value)}
              placeholder="운송장 번호를 입력하세요"
              className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-xl px-4 py-2.5 text-sm"
            />
          </div>
        </div>

        {/* 스마트 피킹 동선 가이드 목록 */}
        <div className="border-t border-slate-100 dark:border-slate-800 pt-6">
          <div className="flex justify-between items-center mb-4">
            <div className="flex items-center space-x-2">
              <Navigation className="w-5 h-5 text-indigo-500 animate-bounce" />
              <h3 className="text-lg font-bold">최적 동선 스마트 피킹 가이드 (Bin Sort)</h3>
            </div>
            <span className="text-xs text-indigo-500 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/20 border border-indigo-100 dark:border-indigo-900/50 px-2.5 py-1 rounded-full font-semibold">
              자재 창고 왕복 방지 동선 정렬 완료
            </span>
          </div>

          <table className="w-full text-left text-sm text-slate-600 dark:text-slate-300">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-400 dark:text-slate-500 font-semibold">
                <th className="py-2.5">피킹 순번</th>
                <th className="py-2.5">자재 품목명</th>
                <th className="py-2.5">출고 수량</th>
                <th className="py-2.5">적치 위치 (Bin Location)</th>
              </tr>
            </thead>
            <tbody>
              {pickingList.map((item, idx) => (
                <tr key={idx} className="border-b border-slate-50 dark:border-slate-800/40 hover:bg-slate-50/50 dark:hover:bg-slate-800/20 transition-colors">
                  <td className="py-3 font-mono font-bold text-slate-400">{idx + 1}</td>
                  <td className="py-3 font-semibold text-slate-700 dark:text-slate-200">{item.item_name}</td>
                  <td className="py-3 font-bold text-slate-800 dark:text-white font-mono">{item.qty}개</td>
                  <td className="py-3 font-mono text-indigo-500 dark:text-indigo-400 flex items-center space-x-1">
                    <MapPin className="w-3.5 h-3.5 flex-shrink-0" />
                    <span>{item.bin_location_code}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {pickingList.length === 0 && (
            <div className="text-center py-16 text-slate-400">
              출고 대기 품목이 없습니다. 상단에서 수주서를 선택해 주세요.
            </div>
          )}
        </div>

        {pickingList.length > 0 && (
          <div className="flex justify-end border-t border-slate-100 dark:border-slate-800 pt-6">
            <button
              onClick={handleCreateShipment}
              className="flex items-center space-x-2 px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold shadow-md shadow-indigo-600/10 transition-colors"
            >
              <Truck className="w-5 h-5" />
              <span>출하 지시 발행</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
