 "use client";

import { useState, useEffect, useRef } from "react";
import { collection, getDocs, limit, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

export interface SalesOrder {
  id: string;
  order_number: string;
  client_name: string;
  items?: { item_id?: string | null; item_name?: string; qty?: number; quantity?: number; bin_location_code?: string }[];
}

export interface PickingItem {
  item_id: string;
  item_name: string;
  qty: number;
  bin_location_code: string;
}

export function useShipmentCreator() {
  const { appUser } = useAuth();
  const router = useRouter();
  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState("");
  const [pickingList, setPickingList] = useState<PickingItem[]>([]);
  
  // 배송 정보 상태
  const [carrier, setCarrier] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const orderKeysRef = useRef<Record<string, string>>({});

  useEffect(() => {
    const cc = appUser?.company_code;
    if (!cc) return;

    const loadOrders = async () => {
      try {
        const q = query(collection(db, "Companies", cc, "SalesOrders"), where("status", "==", "PENDING"), limit(100));
        const snap = await getDocs(q);
        setOrders(snap.docs.map(doc => ({ id: doc.id, ...doc.data() as any })));
      } catch (err) {
        toast.error("수주 대장 목록을 불러오지 못했습니다.");
      }
    };

    loadOrders();
  }, [appUser]);

  // 수주서 선택 시 최적 피킹 동선 정렬 및 로드
  const handleOrderChange = (orderId: string) => {
    setSelectedOrderId(orderId);
    const match = orders.find(o => o.id === orderId);
    if (!match || !match.items) {
      setPickingList([]);
      return;
    }

    // [피킹 동선 최적화]: bin_location_code(WH-ZONE-COL-ROW)를 파싱하여 Zone 및 Col 우선으로 정렬
    const sorted = [...match.items].map(it => ({
      item_id: it.item_id || "",
      item_name: it.item_name || "",
      qty: (it.qty ?? it.quantity) || 0,
      bin_location_code: it.bin_location_code || "WH01-ZONE_UNKNOWN-COL00-ROW0"
    })).sort((a, b) => {
      return a.bin_location_code.localeCompare(b.bin_location_code);
    });

    setPickingList(sorted);
  };

  const handleCreateShipment = async () => {
    if (!selectedOrderId) {
      toast.error("출하 대상 수주서를 선택해 주세요.");
      return;
    }
    if (!invoiceNo.trim()) {
      toast.error("배송 송장 번호를 입력해 주세요.");
      return;
    }

    const token = localStorage.getItem("cobil_auth_token") || "";
    const cc = appUser?.company_code || "";

    if (!orderKeysRef.current[selectedOrderId]) {
      orderKeysRef.current[selectedOrderId] = crypto.randomUUID();
    }
    const idempotencyKey = orderKeysRef.current[selectedOrderId];

    try {
      const res = await fetch("/api/scm", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          action: "CREATE_SHIPMENT",
          payload: {
            idempotency_key: idempotencyKey,
            shipmentData: {
              order_id: selectedOrderId,
              order_number: orders.find(o => o.id === selectedOrderId)?.order_number || "",
              carrier,
              invoice_no: invoiceNo,
              bin_location_code: pickingList[0]?.bin_location_code || "HQ", // 대표 최적 위치
              status: "READY"
            }
          }
        })
      });

      if (res.ok) {
        delete orderKeysRef.current[selectedOrderId];
        toast.success("출하 지시 및 배송 송장 등록이 완료되었습니다.");
        router.push("/orders/shipments");
      } else {
        const data = await res.json();
        toast.error(data.error || "출하 처리에 실패했습니다.");
      }
    } catch (err) {
      toast.error("서버 통신 실패");
    }
  };

  return {
    orders,
    selectedOrderId,
    pickingList,
    carrier,
    setCarrier,
    invoiceNo,
    setInvoiceNo,
    handleOrderChange,
    handleCreateShipment
  };
}
