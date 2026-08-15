"use client";

import { useState, useEffect } from "react";
import { db } from "@/lib/firebase";
import { safeOnSnapshot } from "@/utils/firestoreUtils";

export function useApiConfigState(company_code?: string) {
  const [isPopbillEnabled, setIsPopbillEnabled] = useState(false);
  const [isCodefCardEnabled, setIsCodefCardEnabled] = useState(false);

  useEffect(() => {
    let globalUnsub = () => {};
    let tenantUnsub = () => {};

    import("firebase/firestore").then(({ doc }) => {
      let globalPopbill = false;
      let globalCodef = false;

      // 1. 글로벌 설정 감시
      globalUnsub = safeOnSnapshot(doc(db, "system_config", "global_apis"), (snapshot) => {
        if (snapshot.exists()) {
          const data = snapshot.data();
          globalPopbill = data.tax_invoice_enabled ?? false;
          globalCodef = data.card_enabled ?? false;
          setIsPopbillEnabled(globalPopbill);
          setIsCodefCardEnabled(globalCodef);
        }
      }, "Global APIs Config");

      // 2. 테넌트(회사)별 설정 감시 (있으면 글로벌 설정 덮어쓰기)
      if (company_code) {
        tenantUnsub = safeOnSnapshot(doc(db, "Companies", company_code, "config", "apis"), (snapshot) => {
          if (snapshot.exists()) {
            const data = snapshot.data();
            // 테넌트 설정이 우선 (만약 값이 없다면 글로벌 Fallback)
            setIsPopbillEnabled(data.tax_invoice_enabled ?? globalPopbill);
            setIsCodefCardEnabled(data.card_enabled ?? globalCodef);
          } else {
            // 테넌트 설정 문서가 아예 없으면 글로벌 설정 따름
            setIsPopbillEnabled(globalPopbill);
            setIsCodefCardEnabled(globalCodef);
          }
        }, "Tenant APIs Config");
      }
    });

    return () => {
      globalUnsub();
      tenantUnsub();
    };
  }, [company_code]);

  return { isPopbillEnabled, isCodefCardEnabled };
}
