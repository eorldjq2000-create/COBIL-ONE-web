"use client";

import { useState, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { apiFetch } from "@/lib/apiClient";
import { useLanguage } from "@/contexts/LanguageContext";
import { buildPrBody, ShortagePrRow } from "./shorts.logic";

interface UseCreateShortagePrParams {
  lang: string;
}

export function useCreateShortagePr({ lang }: UseCreateShortagePrParams) {
  const router = useRouter();
  const { t } = useLanguage();
  const [submitting, setSubmitting] = useState(false);
  const idempotencyKeyRef = useRef<string | null>(null);

  const createPr = useCallback(
    async (selectedRows: ShortagePrRow[], todayKst: string): Promise<boolean> => {
      if (submitting) return false;
      if (!selectedRows || selectedRows.length === 0) return false;

      if (!idempotencyKeyRef.current) {
        idempotencyKeyRef.current = crypto.randomUUID();
      }
      const key = idempotencyKeyRef.current;

      setSubmitting(true);
      try {
        const body = buildPrBody(selectedRows, todayKst);
        const res = await apiFetch("/api/trade/purchase-requests", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": key,
          },
          body: JSON.stringify(body),
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          if (errData?.code === "ITEM_NOT_FOUND") {
            toast.error(t("삭제된 품목이 포함되어 있습니다"));
          } else {
            toast.error(t("구매요청 생성 실패"));
          }
          return false;
        }

        idempotencyKeyRef.current = null;
        toast.success(t("구매요청 초안을 만들었습니다"), {
          action: {
            label: t("구매요청 바로가기"),
            onClick: () => router.push(`/${lang}/orders/request`),
          },
        });
        return true;
      } catch {
        toast.error(t("구매요청 생성 실패"));
        return false;
      } finally {
        setSubmitting(false);
      }
    },
    [submitting, lang, router, t]
  );

  return {
    createPr,
    submitting,
  };
}
