"use client";

import { useState, useEffect, useRef } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiFetch } from "@/lib/apiClient";
import { v2List, v2Fetch } from "@/lib/v2/client";
import { toast } from "sonner";
import { useLocalizedRouter } from "@/hooks/useLocalizedRouter";
import {
  buildInstructBody,
  buildInstructLines,
  clampLineQty,
  applyPreview,
  DEFAULT_BIN,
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
export interface WarehouseOption { id: string; name: string; }

export function useShipmentCreator() {
  const { appUser } = useAuth();
  const { t } = useLanguage();
  const tRef = useRef(t);
  tRef.current = t;
  const userCompanyCode = appUser?.company_code;
  const userUid = appUser?.uid;
  const router = useLocalizedRouter();
  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([]);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState("");
  const [pickingList, setPickingList] = useState<PickingItem[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [carrier, setCarrier] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const createIdemRef = useRef<{ sig: string; key: string } | null>(null);
  const previewSeqRef = useRef(0);

  useEffect(() => {
    v2List<any>("sales-orders", { limit: 100 })
      .then((res) => {
        setOrders((res.rows || []).map((r: any) => ({
          id: r.id,
          order_number: r.order_number || r.document_no || r.order_no || r.id,
          client_name: r.client_name || r.recipient_name || r.party_name || r.party_id || "",
          items: r.items || [],
        })));
      })
      .catch(() => toast.error(tRef.current("수주 대장 목록을 불러오지 못했습니다.")));

    v2List<any>("stock-locations", { limit: 100 })
      .then((res) => {
        const list = (res.rows || []).map((d: any) => ({
          id: d.id,
          name: d.name || d.code || (d.branch_id ? `[${d.branch_id}] ${d.list_name || d.name || d.id}` : d.id),
        }));
        setWarehouses(list);
        if (list.length === 1) setSelectedWarehouseId(list[0].id);
      })
      .catch(() => toast.error(tRef.current("창고 목록을 불러오지 못했습니다.")));
  }, [userCompanyCode, userUid]);

  useEffect(() => {
    if (!selectedOrderId || !selectedWarehouseId) return;
    const seq = ++previewSeqRef.current;
    const q = new URLSearchParams({ sales_order_id: selectedOrderId, from_location_id: selectedWarehouseId });
    apiFetch(`/api/v2/shipments/picking?${q}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (seq !== previewSeqRef.current || !data?.rows) return;
        setPickingList((prev) => {
          const mapped = data.rows.map((r: any) => ({
            item_key: r.sales_order_line_id || r.item_id,
            location_code: r.available_lots?.[0]?.lot_id || null,
            match: r.available_lots?.length > 0 ? ('EXACT' as const) : ('NOT_FOUND' as const),
            available: r.available_lots?.reduce((s: number, l: any) => s + Number(l.available_quantity || 0), 0) || 0,
          }));
          if (prev.length === 0 && data.rows.length > 0) {
            return data.rows.map((r: any) => {
              const rem = Number(r.remaining_quantity || r.quantity || 0);
              return {
                item_key: r.sales_order_line_id || r.item_id,
                sales_order_line_id: r.sales_order_line_id,
                item_name: r.item_name || r.item_id,
                remaining: rem,
                qty: rem,
                bin_location_code: DEFAULT_BIN,
                available: r.available_lots?.reduce((s: number, l: any) => s + Number(l.available_quantity || 0), 0) || 0,
                match: r.available_lots?.length > 0 ? ('EXACT' as const) : ('NOT_FOUND' as const),
              };
            });
          }
          return applyPreview(prev, mapped);
        });
      })
      .catch(() => {});
  }, [selectedOrderId, selectedWarehouseId]);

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
      const msgMap = {
        NO_ORDER: t("출하 대상 수주서를 선택해 주세요."),
        NO_WAREHOUSE: t("출하 창고를 선택해 주세요."),
        NO_LINES: t("지시할 수량을 입력해 주세요."),
      };
      toast.error(msgMap[built.reason]);
      return;
    }
    const v2Payload: Record<string, unknown> = {
      sales_order_id: selectedOrderId,
      from_location_id: selectedWarehouseId,
      lines: pickingList.filter((l) => l.qty > 0).map((l) => ({
        sales_order_line_id: l.sales_order_line_id || l.item_key,
        quantity: l.qty,
      })),
    };
    if (invoiceNo?.trim() && /^[A-Za-z0-9_-]+$/.test(invoiceNo.trim())) {
      v2Payload.tracking_no = invoiceNo.trim();
    }
    const sig = JSON.stringify(['POST', '/api/v2/shipments', v2Payload]);
    if (!createIdemRef.current || createIdemRef.current.sig !== sig) {
      createIdemRef.current = { sig, key: crypto.randomUUID() };
    }
    const idempotencyKey = createIdemRef.current.key;
    setSubmitting(true);
    try {
      const data = await v2Fetch<{ stockWarnings?: { item_key: string; available: number; requested: number }[] }>("/api/v2/shipments", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
        body: JSON.stringify(v2Payload),
      });
      createIdemRef.current = null;
      const warnings: { item_key: string; available: number; requested: number }[] = data?.stockWarnings || [];
      if (warnings.length > 0) {
        const nameOf = (k: string) => pickingList.find((l) => l.item_key === k)?.item_name || k;
        const detail = warnings.map((w) => `${nameOf(w.item_key)} (${t("가용")} ${w.available} / ${t("요청")} ${w.requested})`).join(", ");
        toast.warning(`${t("재고 부족 경고")}: ${detail}`);
      }
      toast.success(t("출하 지시가 등록되었습니다."));
      router.push("/orders/shipments");
    } catch (err: any) {
      toast.error(err?.message || t("출하 처리에 실패했습니다."));
    } finally {
      setSubmitting(false);
    }
  };

  return {
    orders, warehouses, selectedWarehouseId, setSelectedWarehouseId,
    selectedOrderId, pickingList, setLineQty, submitting,
    carrier, setCarrier, invoiceNo, setInvoiceNo,
    handleOrderChange, handleCreateShipment,
  };
}
