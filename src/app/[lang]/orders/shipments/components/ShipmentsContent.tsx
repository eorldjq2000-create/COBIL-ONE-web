"use client";

import React, { useState, useEffect } from "react";
import { collection, query, orderBy, limit } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useRouter } from "next/navigation";
import SnapScrollContainer from "@/components/common/SnapScrollContainer";
import { subscribeScoped } from "@/lib/branch/clientScope";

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

  useEffect(() => {
    const cc = appUser?.company_code;
    if (!cc) return;

    // 실시간 출하 목록 동기화
    const q = query(
      collection(db, "Companies", cc, "Shipments"),
      orderBy("created_at", "desc"),
      limit(200)
    );
    const unsub = subscribeScoped(
      q,
      (snap) => {
        const list = snap.docs.map((doc) => ({ id: doc.id, ...(doc.data() as any) }));
        setShipments(list);
        setLoading(false);
      },
      (err) => {
        console.error("출하 목록 로드 실패:", err);
        setLoading(false);
      },
      { orderBy: "created_at", direction: "desc", limit: 200 }
    );

    return () => unsub();
  }, [appUser]);

  const handleSnapChange = (id: string) => {
    const route = id.replace("shipments-", "");
    const newUrl = route === "dashboard" || route === "summary" ? "/orders/shipments" : `/orders/shipments?view=${route}`;
    if (window.location.pathname + window.location.search !== newUrl) {
      router.replace(newUrl, { scroll: false });
    }
  };

  return (
    <SnapScrollContainer initialId="shipments-dashboard" onSnapChange={handleSnapChange}>
      {/* Frame 1: 물류 & 배송 요약 대시보드 */}
      <section
        id="shipments-dashboard"
        className="w-full h-[100dvh] shrink-0 overflow-hidden"
        style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
      >
        <main className="w-full h-full overflow-y-auto custom-scrollbar max-w-7xl mx-auto p-4 md:p-8 space-y-6 md:space-y-8">
          <ShipmentsHeader />
          <ShipmentsKpiCards shipments={shipments} />
          <TradeComplianceEngine />
          <div className="h-[200px] shrink-0 w-full" />
        </main>
      </section>

      {/* Frame 2: 출하 및 배송 지시 대장 */}
      <section
        id="shipments-tracking"
        className="w-full h-[100dvh] shrink-0 overflow-hidden"
        style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
      >
        <main className="w-full h-full overflow-y-auto custom-scrollbar max-w-7xl mx-auto p-4 md:p-8 space-y-6">
          <ShipmentsTable shipments={shipments} loading={loading} />
          <div className="h-[200px] shrink-0 w-full" />
        </main>
      </section>
    </SnapScrollContainer>
  );
}
