"use client";

import { useState, useEffect, useRef } from "react";
import { collection, query, where, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useOfflineSyncQueueContext } from "@/contexts/OfflineSyncQueueContext";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { ArrowLeft, Send, Wifi, WifiOff } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useApiClient } from "@/lib/apiClient";
import InspectOrderSelector, { PurchaseOrder } from "./InspectOrderSelector";
import InspectItemList, { InspectItem } from "./InspectItemList";
import { getScopedDocs } from "@/lib/branch/clientScope";

export default function InboundInspectContent() {
  const { t } = useLanguage(), { appUser } = useAuth(), router = useRouter(), apiFetch = useApiClient();
  const { isOnline, pendingQueueCount } = useOfflineSyncQueueContext();
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [warehouses, setWarehouses] = useState<{ id: string; name: string }[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState("");
  const [selectedWarehouseId, setSelectedWarehouseId] = useState("");
  const [inspectItems, setInspectItems] = useState<InspectItem[]>([]);
  const [barcodeInput, setBarcodeInput] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const inboundKeyRef = useRef<string>("");

  useEffect(() => {
    const cc = appUser?.company_code;
    if (!cc) return;
    getScopedDocs(query(collection(db, "Companies", cc, "PurchaseOrders"), where("status", "in", ["APPROVED", "PENDING_INBOUND"])), { baseDisjunctions: 2 })
      .then((s) => setOrders(s.docs.map((d) => {
        const data = d.data();
        return { id: d.id, order_number: data.po_number || data.order_number || d.id, client_name: data.supplier_name || data.vendor_name || data.client_name || "공급처", items: data.items };
      }))).catch(() => toast.error("발주서 목록을 불러오는 데 실패했습니다."));

    getScopedDocs(query(collection(db, "Companies", cc, "Inventory_Lists"), where("is_deleted", "==", false)))
      .then((s) => setWarehouses(s.docs.map((d) => {
        const data = d.data();
        return { id: d.id, name: `[${data.branch_id || "공통"}] ${data.list_name || data.name || d.id}` };
      }))).catch(console.error);
  }, [appUser]);

  const handleOrderChange = async (orderId: string) => {
    setSelectedOrderId(orderId);
    if (orderId) {
      inboundKeyRef.current = typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `inb_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    }
    const cc = appUser?.company_code;
    if (!orderId || !cc) return setInspectItems([]);
    const match = orders.find((o) => o.id === orderId);
    if (match?.items && match.items.length > 0) {
      return setInspectItems(match.items.map((it: any) => {
        const q = Number(it.quantity ?? it.qty ?? 0);
        const rem = Math.max(0, q - Number(it.received_qty || 0));
        return {
          item_id: it.item_id, item_name: it.item_name, expected_qty: rem,
          good_qty: rem, defect_qty: 0, barcode: it.barcode || `BAR-${String(it.item_id || "000000").slice(0, 6).toUpperCase()}`,
        };
      }));
    }
    try {
      const snap = await getDocs(collection(db, "Companies", cc, "PurchaseOrders", orderId, "Items"));
      setInspectItems(!snap.empty ? snap.docs.map((d) => {
        const data = d.data(), q = Number(data.quantity ?? data.qty ?? 0), rem = Math.max(0, q - Number(data.received_qty || 0));
        return { item_id: data.item_id || d.id, item_name: data.item_name || "품목", expected_qty: rem, good_qty: rem, defect_qty: 0, barcode: data.barcode || `BAR-${String(data.item_id || d.id).slice(0, 6).toUpperCase()}` };
      }) : []);
    } catch { setInspectItems([]); }
  };

  const handleBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!barcodeInput.trim()) return;
    const idx = inspectItems.findIndex((it) => it.barcode === barcodeInput.trim());
    if (idx !== -1) { toast.success(`바코드 인식 성공: ${inspectItems[idx].item_name}`); setBarcodeInput(""); }
    else { toast.error("일치하는 바코드 자재가 존재하지 않습니다."); }
  };

  const handleQtyChange = (idx: number, key: "good_qty" | "defect_qty", val: number) => {
    const next = [...inspectItems];
    next[idx] = { ...next[idx], [key]: Math.max(0, val) };
    setInspectItems(next);
  };

  const handleSubmitInspect = async () => {
    if (!selectedOrderId) return toast.error("대상 발주서를 선택해 주세요.");
    if (!selectedWarehouseId) return toast.error("창고를 선택해주세요.");
    if (!isOnline) return toast.error("오프라인 상태에서는 입고 검수를 전송할 수 없습니다. 온라인 연결 후 다시 시도해 주세요.");

    const validItems = inspectItems
      .filter((it) => (Number(it.good_qty) || 0) > 0 || (Number(it.defect_qty) || 0) > 0)
      .map((it) => ({
        item_id: it.item_id,
        item_name: it.item_name,
        good_qty: Number(it.good_qty) || 0,
        defect_qty: Number(it.defect_qty) || 0,
      }));

    if (validItems.length === 0) {
      return toast.error("전송할 검수 품목이 없습니다. 입고 수량을 입력해 주세요.");
    }

    if (!inboundKeyRef.current) {
      inboundKeyRef.current = typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `inb_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    }
    const inboundKey = inboundKeyRef.current;
    const payload = {
      inbound_key: inboundKey,
      order_id: selectedOrderId,
      warehouse_id: selectedWarehouseId,
      items: validItems,
    };
    setIsSubmitting(true);
    try {
      const res = await apiFetch("/api/scm", { method: "POST", body: JSON.stringify({ action: "INBOUND_CHECK", payload }) });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        toast.success(t("입고 검수가 성공적으로 등록 완료되었습니다."));
        if (data.qms_pending && Number(data.qms_pending) > 0) {
          toast.info(`${t("품질 검사 대기")} ${data.qms_pending}${t("건이 생겼습니다.")}`);
        }
        router.push("/orders/inbound");
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || "입고 처리에 실패했습니다.");
      }
    } catch { toast.error("서버 통신 중 오류가 발생했습니다."); }
    finally { setIsSubmitting(false); }
  };

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6 text-slate-800 dark:text-white">
      <div className="flex justify-between items-center">
        <div className="flex items-center space-x-3">
          <button onClick={() => router.back()} className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full">
            <ArrowLeft className="w-5 h-5 text-slate-600 dark:text-slate-400" />
          </button>
          <h2 className="text-xl font-bold">{t("실시간 입고 검수 (Inbound Inspect)")}</h2>
        </div>
        <div className={`flex items-center space-x-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${
          isOnline ? "bg-emerald-50 text-emerald-600 border-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20"
                   : "bg-rose-50 text-rose-600 border-rose-100 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20"
        }`}>
          {isOnline ? (<><Wifi className="w-3.5 h-3.5" /><span>{t("온라인 모드")}</span></>) : (<><WifiOff className="w-3.5 h-3.5" /><span>{t("오프라인 단독 보존 모드 (")}{pendingQueueCount}{t("건 대기)")}</span></>)}
        </div>
      </div>
      <div className="bg-white dark:bg-slate-900 rounded-[24px] border border-slate-100 dark:border-slate-800 p-6 shadow-sm space-y-6">
        <div>
          <label className="block text-sm font-semibold text-slate-600 dark:text-slate-400 mb-2">{t("대상 창고 지정 *")}</label>
          <select value={selectedWarehouseId} onChange={(e) => setSelectedWarehouseId(e.target.value)} className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-xl px-4 py-2.5 text-sm">
            <option value="">{t("창고를 선택하세요")}</option>
            {warehouses.map((wh) => (<option key={wh.id} value={wh.id}>{wh.name}</option>))}
          </select>
        </div>
        <InspectOrderSelector orders={orders} selectedOrderId={selectedOrderId} barcodeInput={barcodeInput} onOrderChange={handleOrderChange} onBarcodeInput={setBarcodeInput} onBarcodeSubmit={handleBarcodeSubmit} />
        <InspectItemList items={inspectItems} onQtyChange={handleQtyChange} />
        {inspectItems.length > 0 && (
          <div className="flex justify-end border-t border-slate-100 dark:border-slate-800 pt-6">
            <button
              onClick={handleSubmitInspect}
              disabled={isSubmitting}
              className={`flex items-center space-x-2 px-6 py-3 rounded-xl font-bold shadow-md shadow-indigo-600/10 transition-colors ${
                isSubmitting ? "bg-indigo-400 cursor-not-allowed text-white" : "bg-indigo-600 hover:bg-indigo-700 text-white"
              }`}
            >
              <Send className="w-4 h-4" /><span>{t("검수 결과 전송")}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
