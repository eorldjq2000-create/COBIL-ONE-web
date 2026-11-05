"use client";

import { useState, useEffect, useRef } from "react";
import { collection, getDocs, limit, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiFetch } from "@/lib/apiClient";
import { toast } from "sonner";
import { useLocalizedRouter } from "@/hooks/useLocalizedRouter";
import { getScopedDocs } from "@/lib/branch/clientScope";
import {
  buildInstructBody,
  buildInstructLines,
  clampLineQty,
  applyPreview,
  type InstructLine,
  type OrderItemInput,
} from "./shipmentInstructLines";

export interface SalesOrder {
  id: string;
  order_number: string;
  client_name: string;
  items?: OrderItemInput[];
}

export type PickingItem = InstructLine;

export interface WarehouseOption {
  id: string;
  name: string;
}

const INSTRUCTABLE_STATUSES = ["WAITING_SHIPMENT", "PARTIALLY_SHIPPED", "APPROVED"];

export function useShipmentCreator() {
  const { appUser } = useAuth();
  const { t } = useLanguage();
  const router = useLocalizedRouter();
  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([]);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState("");
  const [pickingList, setPickingList] = useState<PickingItem[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // 배송 정보 상태
  const [carrier, setCarrier] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const orderKeysRef = useRef<Record<string, string>>({});

  useEffect(() => {
    const cc = appUser?.company_code;
    if (!cc) return;

    const loadOrders = async () => {
      try {
        const q = query(
          collection(db, "Companies", cc, "SalesOrders"),
          where("status", "in", INSTRUCTABLE_STATUSES),
          limit(100)
        );
        const snap = await getScopedDocs(q, { baseDisjunctions: 3, limit: 100 });
        setOrders(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SalesOrder, "id">) })));
      } catch {
        toast.error(t("수주 대장 목록을 불러오지 못했습니다."));
      }
    };

    const loadWarehouses = async () => {
      try {
        const q = query(collection(db, "Companies", cc, "Inventory_Lists"), where("is_deleted", "==", false));
        const snap = await getScopedDocs(q);
        const list = snap.docs.map((d) => {
          const data = d.data();
          return { id: d.id, name: `[${data.branch_id || t("공통")}] ${data.list_name || ""}` };
        });
        setWarehouses(list);
        if (list.length === 1) setSelectedWarehouseId(list[0].id);
      } catch {
        toast.error(t("창고 목록을 불러오지 못했습니다."));
      }
    };

    loadOrders();
    loadWarehouses();
  }, [appUser]);

  const previewSeqRef = useRef(0);

  useEffect(() => {
    if (!selectedOrderId || !selectedWarehouseId) return;
    const seq = ++previewSeqRef.current;
    const q = new URLSearchParams({ salesOrderId: selectedOrderId, warehouseId: selectedWarehouseId });
    apiFetch(`/api/logistics/shipments/picking-preview?${q}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (seq === previewSeqRef.current && data?.rows) {
          setPickingList((prev) => applyPreview(prev, data.rows));
        }
      })
      .catch(() => {});
  }, [selectedOrderId, selectedWarehouseId]);

  // 수주서 선택 시 남은 수량 기준 지시 행 구성 (bin_location_code 피킹 동선 정렬)
  const handleOrderChange = (orderId: string) => {
    setSelectedOrderId(orderId);
    const match = orders.find((o) => o.id === orderId);
    setPickingList(match ? buildInstructLines(match) : []);
  };

  const setLineQty = (itemKey: string, n: number) => {
    setPickingList((prev) =>
      prev.map((l) => (l.item_key === itemKey ? { ...l, qty: clampLineQty(l, n) } : l))
    );
  };

  const handleCreateShipment = async () => {
    if (submitting) return;
    const built = buildInstructBody({
      salesOrderId: selectedOrderId,
      warehouseId: selectedWarehouseId,
      lines: pickingList,
      carrier,
      invoiceNo,
    });
    if (!built.ok) {
      const msg = {
        NO_ORDER: t("출하 대상 수주서를 선택해 주세요."),
        NO_WAREHOUSE: t("출하 창고를 선택해 주세요."),
        NO_LINES: t("지시할 수량을 입력해 주세요."),
      }[built.reason];
      toast.error(msg);
      return;
    }

    if (!orderKeysRef.current[selectedOrderId]) {
      orderKeysRef.current[selectedOrderId] = crypto.randomUUID();
    }
    const idempotencyKey = orderKeysRef.current[selectedOrderId];

    setSubmitting(true);
    try {
      const res = await apiFetch("/api/logistics/shipments/instruct", {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        body: JSON.stringify(built.body),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        delete orderKeysRef.current[selectedOrderId];
        const warnings: { item_key: string; available: number; requested: number }[] = data.stockWarnings || [];
        if (warnings.length > 0) {
          const nameOf = (k: string) => pickingList.find((l) => l.item_key === k)?.item_name || k;
          const detail = warnings
            .map((w) => `${nameOf(w.item_key)} (${t("가용")} ${w.available} / ${t("요청")} ${w.requested})`)
            .join(", ");
          toast.warning(`${t("재고 부족 경고")}: ${detail}`);
        }
        toast.success(t("출하 지시가 등록되었습니다."));
        router.push("/orders/shipments");
      } else {
        toast.error(data.error || t("출하 처리에 실패했습니다."));
      }
    } catch {
      toast.error(t("서버 통신 실패"));
    } finally {
      setSubmitting(false);
    }
  };

  return {
    orders,
    warehouses,
    selectedWarehouseId,
    setSelectedWarehouseId,
    selectedOrderId,
    pickingList,
    setLineQty,
    submitting,
    carrier,
    setCarrier,
    invoiceNo,
    setInvoiceNo,
    handleOrderChange,
    handleCreateShipment,
  };
}
