"use client";

import { useEffect, useState } from "react";
import { isLocalInstallMode } from "@/lib/local/localMode";

export interface TaxProviderStatus {
  loaded: boolean;
  configured: boolean;
  testMode: boolean;
}

/** 서버가 판정한 자동 발행 연결 여부(불리언만). 실패·미연결이면 수동 대체 안내를 보여준다 */
export function useTaxProviderStatus(company_code?: string): TaxProviderStatus {
  const [status, setStatus] = useState<TaxProviderStatus>({ loaded: false, configured: false, testMode: false });

  useEffect(() => {
    if (isLocalInstallMode() || !company_code) {
      if (isLocalInstallMode()) setStatus({ loaded: true, configured: false, testMode: false });
      return;
    }
    const controller = new AbortController();
    fetch("/api/finance/tax/provider-status", { signal: controller.signal })
      .then(async (res) => {
        const data = res.ok ? await res.json() : null;
        setStatus({
          loaded: true,
          configured: Boolean(data?.configured),
          testMode: Boolean(data?.testMode),
        });
      })
      .catch((caught: unknown) => {
        if ((caught as { name?: string })?.name === "AbortError") return;
        setStatus({ loaded: true, configured: false, testMode: false });
      });
    return () => controller.abort();
  }, [company_code]);

  return status;
}
