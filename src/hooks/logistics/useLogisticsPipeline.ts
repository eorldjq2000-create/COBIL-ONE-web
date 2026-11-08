"use client";

import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useRouter, useParams } from "next/navigation";
import { v2List } from "@/lib/v2/client";
import { useV2Realtime } from "@/hooks/v2/useV2Realtime";
import {
  PIPELINE_LIMIT,
  RECEIVABLE_PO_STATUSES,
  SHIPPABLE_ORDER_STATUSES,
  newestFirst,
  toOrderCard,
  toPoCard,
  type PipelineOrderCard,
  type PipelinePoCard,
} from "./pipelineMappers";

export type { PipelineOrderCard, PipelinePoCard };

export function useLogisticsPipeline() {
  const { appUser } = useAuth();
  const router = useRouter();
  const params = useParams();
  const lang = (params?.lang as string) || "ko";

  const [pendingShipments, setPendingShipments] = useState<PipelineOrderCard[]>([]);
  const [pendingReceipts, setPendingReceipts] = useState<PipelinePoCard[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const cc = appUser?.company_code;
    if (!cc) {
      setPendingShipments([]);
      setPendingReceipts([]);
      setError(null);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const [ordersRes, posRes, partiesRes] = await Promise.all([
        v2List<Record<string, unknown>>("sales-orders", { limit: PIPELINE_LIMIT }, { companyId: cc }),
        v2List<Record<string, unknown>>("purchase-orders", { limit: PIPELINE_LIMIT }, { companyId: cc }),
        v2List<Record<string, unknown>>("parties", { limit: 100 }, { companyId: cc }),
      ]);

      const partyMap = new Map<string, string>();
      for (const p of partiesRes.rows) {
        if (typeof p.id === "string") {
          partyMap.set(p.id, String(p.legal_name || p.trade_name || p.id));
        }
      }

      const validOrders = ordersRes.rows.filter((row) =>
        (SHIPPABLE_ORDER_STATUSES as readonly string[]).includes(String(row.status || ""))
      );
      setPendingShipments(
        newestFirst(
          validOrders.map((d) => {
            const clientName = typeof d.party_id === "string" ? partyMap.get(d.party_id) : undefined;
            return toOrderCard(String(d.id), { ...d, client_name: clientName || d.client_name });
          })
        )
      );

      const validPos = posRes.rows.filter((row) =>
        (RECEIVABLE_PO_STATUSES as readonly string[]).includes(String(row.status || ""))
      );
      setPendingReceipts(
        newestFirst(
          validPos.map((d) => {
            const supplierName = typeof d.supplier_id === "string" ? partyMap.get(d.supplier_id) : undefined;
            return toPoCard(String(d.id), { ...d, supplier_name: supplierName || d.supplier_name });
          })
        )
      );
    } catch (err: any) {
      console.error("Logistics pipeline fetch error:", err);
      setError(err instanceof Error ? err.message : String(err || "오류가 발생했습니다."));
    } finally {
      setIsLoading(false);
    }
  }, [appUser?.company_code]);

  useEffect(() => {
    reload();
  }, [reload]);

  useV2Realtime(appUser?.company_code, ["sales_order", "purchase_order"], reload);

  const processShipment = () => {
    router.push(`/${lang}/orders/shipments/new`);
  };

  const processReceiptAndInspection = () => {
    router.push(`/${lang}/orders/inbound/inspect`);
  };

  return {
    pendingShipments,
    pendingReceipts,
    isLoading,
    error,
    reload,
    processShipment,
    processReceiptAndInspection,
  };
}
