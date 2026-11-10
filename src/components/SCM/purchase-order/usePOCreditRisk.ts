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
            if (!isMounted) return;
            // 국세청 조회 v2 부재 또는 상태 미확인 시 차단하지 않고 경고만 표시(isAllowed: true)
            if (res && res.riskLevel !== "CRITICAL") {
              setLiveNtsResult({
                ...res,
                isAllowed: true,
              });
            } else {
              setLiveNtsResult(res);
            }
          })
          .catch((err) => {
            console.error("Real-time NTS check failed:", err);
            if (!isMounted) return;
            // NTS 실시간 조회 실패 시 프론트엔드 폴백 적용: 차단하지 않고 경고만 표시
            setLiveNtsResult({
              isAllowed: true,
              riskLevel: "WARNING",
              statusText: "상태 조회 불가 (폴백 허용)",
              alarmPayload: {
                alarmId: `ALARM-FALLBACK-${Date.now()}`,
                title: "⚠️ [거래처 주의 알림] 국세청 실시간 상태 조회 불가",
                message: `거래처 [${selected!.client_name}]의 실시간 국세청 조회가 불가하여 주의 경고만 표시하며 발주는 계속 진행할 수 있습니다.`,
                riskLevel: "WARNING",
                vendorName: selected!.client_name,
                bizNo,
                b_stt: "조회불가",
                timestamp: new Date().toISOString(),
              },
              message: "국세청 실시간 조회 불가 (진행 허용)",
            });
          });
      }
    );

    return () => {
      isMounted = false;
    };
  }, [selectedSupplierId, suppliers, totalAmount]);

  return liveNtsResult || localCreditResult;
}
