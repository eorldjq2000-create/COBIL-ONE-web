"use client";

import { useState, useEffect } from "react";
import { db, auth } from "@/lib/firebase";
import { isLocalInstallMode } from "@/lib/local/localMode";
import { safeOnSnapshot } from "@/utils/firestoreUtils";

export function useApiConfigState(company_code?: string) {
  const [isPopbillEnabled, setIsPopbillEnabled] = useState(false);
  const [isCodefCardEnabled, setIsCodefCardEnabled] = useState(false);

  useEffect(() => {
    if (isLocalInstallMode() || !db) {
      setIsPopbillEnabled(false);
      setIsCodefCardEnabled(false);
      return;
    }
    let isCancelled = false;
    let tenantUnsub = () => {};
    const abortController = new AbortController();

    async function init() {
      let globalPopbill = false;
      let globalCodef = false;

      try {
        // 1. 서버 라우트에서 글로벌 토글 조회
        let token: string | null = null;
        if (auth?.currentUser) {
          token = await auth.currentUser.getIdToken();
        } else if (auth) {
          token = await new Promise<string | null>((resolve) => {
            const unsubAuth = auth.onAuthStateChanged(async (u) => {
              unsubAuth();
              if (u) {
                try {
                  resolve(await u.getIdToken());
                } catch {
                  resolve(null);
                }
              } else {
                resolve(null);
              }
            });
          });
        }

        if (isCancelled) return;

        if (token) {
          const res = await fetch("/api/system/feature-toggles", {
            headers: {
              Authorization: `Bearer ${token}`,
            },
            signal: abortController.signal,
          });

          if (res.ok) {
            const data = await res.json();
            globalPopbill = Boolean(data.taxInvoiceEnabled);
            globalCodef = Boolean(data.cardEnabled);
          }
        }

        if (isCancelled) return;

        // 글로벌 값 반영 (카드는 회사별 opt-in이므로 기본 꺼짐)
        setIsPopbillEnabled(globalPopbill);
        setIsCodefCardEnabled(false);

        // 2. 테넌트(회사)별 설정 감시 (있으면 글로벌 설정 덮어쓰기)
        if (company_code) {
          const { doc } = await import("firebase/firestore");
          if (isCancelled) return;

          tenantUnsub = safeOnSnapshot(
            doc(db, "Companies", company_code, "config", "apis"),
            (snapshot) => {
              if (isCancelled) return;
              if (snapshot.exists()) {
                const data = snapshot.data();
                // 테넌트 설정이 우선 (만약 값이 없다면 글로벌 Fallback)
                setIsPopbillEnabled(data.tax_invoice_enabled ?? globalPopbill);
                setIsCodefCardEnabled(data.card_enabled === true && globalCodef);
              } else {
                // 테넌트 설정 문서가 아예 없으면 카드 수집 꺼짐(회사별 opt-in), 세금계산서는 글로벌 설정 따름
                setIsPopbillEnabled(globalPopbill);
                setIsCodefCardEnabled(false);
              }
            },
            "Tenant APIs Config"
          );
        }
      } catch (err: unknown) {
        if ((err as any)?.name !== "AbortError") {
          console.error("[useApiConfigState] Failed to initialize API config:", err);
        }
      }
    }

    init();

    return () => {
      isCancelled = true;
      abortController.abort();
      tenantUnsub();
    };
  }, [company_code]);

  return { isPopbillEnabled, isCodefCardEnabled };
}
