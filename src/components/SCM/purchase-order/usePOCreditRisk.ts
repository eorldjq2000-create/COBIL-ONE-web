"use client";

import { useState, useEffect, useMemo } from "react";
import { Client } from "@/hooks/usePurchaseOrders";
import { evaluateSupplierCreditRisk } from "@/lib/scm/supplierCreditGuard";

export function usePOCreditRisk(
  selectedSupplierId: string,
  suppliers: Client[],
  totalAmount: number
) {
  const [liveNtsResult, setLiveNtsResult] = useState<any>(null);

  // 부실/휴폐업 거래처 실시간 위험 감지
  const localCreditResult = useMemo(() => {
    if (!selectedSupplierId) return null;
    const selected = suppliers.find((s) => s.id === selectedSupplierId);
    if (!selected) return null;

    const b_stt =
      (selected as any).b_stt ||
      ((selected as any).status === "CLOSED"
        ? "폐업자"
        : (selected as any).status === "SUSPENDED"
        ? "휴업자"
        : "계속사업자");
    return evaluateSupplierCreditRisk(
      {
        vendorId: selected.id,
        vendorName: selected.client_name,
        bizNo:
          (selected as any).biz_number ||
          (selected as any).bizNo ||
          "000-00-00000",
        orderAmount: totalAmount,
      },
      { b_stt, valid: true }
    );
  }, [selectedSupplierId, suppliers, totalAmount]);

  // 국세청(NTS) OpenAPI 실시간 조회
  useEffect(() => {
    if (!selectedSupplierId) {
      setLiveNtsResult(null);
      return;
    }
    const selected = suppliers.find((s) => s.id === selectedSupplierId);
    const bizNo = (selected as any)?.biz_number || (selected as any)?.bizNo;
    if (!bizNo) return;

    let isMounted = true;
    import("@/lib/scm/supplierCreditGuard").then(
      ({ checkVendorCreditLiveWithNts }) => {
        checkVendorCreditLiveWithNts({
          vendorId: selected!.id,
          vendorName: selected!.client_name,
          bizNo,
          orderAmount: totalAmount,
        })
          .then((res) => {
            if (isMounted) setLiveNtsResult(res);
          })
          .catch((err) => {
            console.error("Real-time NTS check failed:", err);
          });
      }
    );

    return () => {
      isMounted = false;
    };
  }, [selectedSupplierId, suppliers, totalAmount]);

  return liveNtsResult || localCreditResult;
}
