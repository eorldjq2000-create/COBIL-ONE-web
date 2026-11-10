"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useRouter } from "next/navigation";
import SnapScrollContainer from "@/components/common/SnapScrollContainer";
import { v2List } from "@/lib/v2/client";
import { useV2Realtime } from "@/hooks/v2/useV2Realtime";

import { Shipment } from "./types";
import { ShipmentsHeader } from "./ShipmentsHeader";
import { ShipmentsKpiCards } from "./ShipmentsKpiCards";
import { TradeComplianceEngine } from "./TradeComplianceEngine";
import { ShipmentsTable } from "./ShipmentsTable";

export default function ShipmentsContent() {
  const { appUser } = useAuth();
  const router = useRouter();
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchShipments = useCallback(async () => {
    const cc = appUser?.company_code;
    if (!cc) {
      setLoading(false);
      return;
    }
    try {
      const res = await v2List<any>("shipments", { limit: 200 }, { companyId: cc });
      const rows = res?.rows || [];
      const list: Shipment[] = rows.map((row: any) => ({
        id: row.id,
        document_no: row.document_no,
        shipment_no: row.document_no || row.shipment_no,
        sales_order_id: row.sales_order_id,
        sales_order_no: row.sales_order_no || row.order_number,
        client_name: row.client_name || row.party_name || row.customer_name,
        carrier_id: row.carrier_id,
        carrier: row.carrier_id || row.carrier,
        carrier_name: row.carrier_name || row.carrier_id || row.carrier,
        tracking_no: row.tracking_no,
        tracking_number: row.tracking_no || row.tracking_number,
        status: row.status,
        created_at: row.created_at,
        shipped_at: row.shipped_at,
        ...row,
      }));
      setShipments(list);
    } catch (err) {
      console.error("출하 목록 로드 실패:", err);
    } finally {
      setLoading(false);
    }
  }, [appUser?.company_code]);

  useEffect(() => {
    fetchShipments();
  }, [fetchShipments]);

  useV2Realtime(appUser?.company_code, ["shipment"], fetchShipments);

  const handleSnapChange = (id: string) => {
    const route = id.replace("shipments-", "");
    const newUrl = route === "dashboard" || route === "summary" ? "/orders/shipments" : `/orders/shipments?view=${route}`;
    if (window.location.pathname + window.location.search !== newUrl) {
      router.replace(newUrl, { scroll: false });
    }
  };

  return (
    <SnapScrollContainer initialId="shipments-dashboard">
      <section
        id="shipments-dashboard"
        className="w-full shrink-0"
      >
        <main className="w-full max-w-7xl mx-auto p-4 md:p-8 space-y-6 md:space-y-8">
          <ShipmentsHeader />
          <ShipmentsKpiCards shipments={shipments} />
          <TradeComplianceEngine />
          <ShipmentsTable shipments={shipments} loading={loading} />
        </main>
      </section>
    </SnapScrollContainer>
  );
}
