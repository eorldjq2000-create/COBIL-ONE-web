"use client";

import { useState, useEffect } from "react";
import { collection, query, where, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useOfflineSyncQueueContext } from "@/contexts/OfflineSyncQueueContext";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { ArrowLeft, Send, Wifi, WifiOff } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import InspectOrderSelector, { PurchaseOrder } from "./components/InspectOrderSelector";
import InspectItemList, { InspectItem } from "./components/InspectItemList";

export default function InboundInspectPage() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const router = useRouter();
  const { isOnline, pendingQueueCount, enqueueAction } = useOfflineSyncQueueContext();

  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState("");
  const [inspectItems, setInspectItems] = useState<InspectItem[]>([]);
  const [barcodeInput, setBarcodeInput] = useState("");

  // 1. 발주 목록 로드
  useEffect(() => {
    const cc = appUser?.company_code;
    if (!cc) return;

    const loadOrders = async () => {
      try {
        const q = query(collection(db, "Companies", cc, "Orders"), where("status", "==", "PENDING"));
        const snap = await getDocs(q);
        setOrders(snap.docs.map(doc => ({ id: doc.id, ...doc.data() as any })));
      } catch (err) {
        toast.error("발주서 목록을 불러오는 데 실패했습니다.");
      }
    };

    loadOrders();
  }, [appUser]);

  // 2. 발주서 선택 시 하위 품목 검수 인터페이스 바인딩
  const handleOrderChange = (orderId: string) => {
    setSelectedOrderId(orderId);
    const match = orders.find(o => o.id === orderId);
    if (!match || !match.items) {
      setInspectItems([]);
      return;
    }

    setInspectItems(
      match.items.map(it => ({
        item_id: it.item_id,
        item_name: it.item_name,
        expected_qty: it.qty,
        good_qty: it.qty,
        defect_qty: 0,
        barcode: it.barcode || `BAR-${it.item_id.slice(0,6).toUpperCase()}`
      }))
    );
  };

  // 3. 바코드 입력 시 해당 자재 자동 하이라이트 및 매칭 처리
  const handleBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!barcodeInput.trim()) return;

    const matchIdx = inspectItems.findIndex(it => it.barcode === barcodeInput.trim());
    if (matchIdx !== -1) {
      toast.success(`바코드 인식 성공: ${inspectItems[matchIdx].item_name}`);
      setBarcodeInput("");
    } else {
      toast.error("일치하는 바코드 자재가 존재하지 않습니다.");
    }
  };

  const handleQtyChange = (index: number, key: "good_qty" | "defect_qty", val: number) => {
    const newItems = [...inspectItems];
    newItems[index] = {
      ...newItems[index],
      [key]: Math.max(0, val)
    };
    setInspectItems(newItems);
  };

  const handleSubmitInspect = async () => {
    if (!selectedOrderId) {
      toast.error("대상 발주서를 선택해 주세요.");
      return;
    }

    const payload = {
      inboundData: {
        order_id: selectedOrderId,
        order_number: orders.find(o => o.id === selectedOrderId)?.order_number || "",
        status: "COMPLETED",
        inspect_date: new Date().toISOString()
      },
      items: inspectItems
    };

    if (!isOnline) {
      enqueueAction({ type: "CREATE", collectionName: "PendingInbound", data: payload } as any);
      router.push("/orders/inbound");
      return;
    }

    const token = localStorage.getItem("cobil_auth_token") || "";
    try {
      const res = await fetch("/api/scm", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          action: "INBOUND_CHECK",
          payload
        })
      });

      if (res.ok) {
        toast.success("입고 검수가 성공적으로 등록 완료되었습니다.");
        router.push("/orders/inbound");
      } else {
        const data = await res.json();
        toast.error(data.error || "입고 처리에 실패했습니다.");
      }
    } catch (err) {
      toast.error("서버 통신 중 오류가 발생했습니다.");
    }
  };

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6 text-slate-800 dark:text-white">
      <div className="flex justify-between items-center">
        <div className="flex items-center space-x-3">
          <button onClick={() => router.back()} className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full">
            <ArrowLeft className="w-5 h-5 text-slate-600 dark:text-slate-400" />
          </button>
          <h2 className="text-xl font-bold">{t('실시간 입고 검수 (Inbound Inspect)')}</h2>
        </div>
        
        <div className={`flex items-center space-x-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${
          isOnline 
            ? "bg-emerald-50 text-emerald-600 border-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20"
            : "bg-rose-50 text-rose-600 border-rose-100 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20"
        }`}>
          {isOnline ? (
            <>
              <Wifi className="w-3.5 h-3.5" />
              <span>{t('온라인 모드')}</span>
            </>
          ) : (
            <>
              <WifiOff className="w-3.5 h-3.5" />
              <span>{t('오프라인 단독 보존 모드 (')}{pendingQueueCount}{t('건 대기)')}</span>
            </>
          )}
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-[24px] border border-slate-100 dark:border-slate-800 p-6 shadow-sm space-y-6">
        <InspectOrderSelector
          orders={orders}
          selectedOrderId={selectedOrderId}
          barcodeInput={barcodeInput}
          onOrderChange={handleOrderChange}
          onBarcodeInput={setBarcodeInput}
          onBarcodeSubmit={handleBarcodeSubmit}
        />

        <InspectItemList
          items={inspectItems}
          onQtyChange={handleQtyChange}
        />

        {inspectItems.length > 0 && (
          <div className="flex justify-end border-t border-slate-100 dark:border-slate-800 pt-6">
            <button
              onClick={handleSubmitInspect}
              className="flex items-center space-x-2 px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold shadow-md shadow-indigo-600/10 transition-colors"
            >
              <Send className="w-4 h-4" />
              <span>{t('검수 결과 전송')}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
