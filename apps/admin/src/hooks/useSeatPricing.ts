"use client";

import { useState, useEffect } from "react";
import { auth, db } from "@/lib/firebase";
import { doc, onSnapshot } from "firebase/firestore";
import { toast } from "sonner";

export interface SeatModuleConfig {
  key: string;
  name: string;
}

export const SEAT_MODULES: SeatModuleConfig[] = [
  { key: "Core", name: "기본 플랫폼 (창고·재고·거래처·캘린더·사내톡)" },
  { key: "Scm", name: "스마트 SCM & 물류" },
  { key: "Finance", name: "스마트 회계 & 세무" },
  { key: "Sales", name: "영업 & 구매 사이클" },
  { key: "Production", name: "생산 & 다단계 BOM" },
  { key: "Hr", name: "인사 & 급여 관리" },
  { key: "Approval", name: "전자결재 & 통제" },
  { key: "Qms", name: "품질 관리 (QMS)" },
];

export interface SeatItem {
  included: number;
  price: number;
}

export function useSeatPricing() {
  const [seats, setSeats] = useState<Record<string, SeatItem>>(() => {
    const initial: Record<string, SeatItem> = {};
    for (const mod of SEAT_MODULES) {
      initial[mod.key] = { included: 5, price: 0 };
    }
    return initial;
  });

  const [priceQms, setPriceQms] = useState<number>(25000);
  const [discountQms, setDiscountQms] = useState<number>(0);
  const [lastSaved, setLastSaved] = useState<Record<string, number>>({});
  const [isSaving, setIsSaving] = useState<boolean>(false);

  useEffect(() => {
    const pricingRef = doc(db, "SystemConfig", "Pricing");
    const unsubscribe = onSnapshot(
      pricingRef,
      (docSnap) => {
        if (!docSnap.exists()) return;
        const data = docSnap.data();
        const nextSeats: Record<string, SeatItem> = {};
        const saved: Record<string, number> = {};

        for (const mod of SEAT_MODULES) {
          const inc = typeof data[`seatIncluded${mod.key}`] === "number"
            ? data[`seatIncluded${mod.key}`]
            : 5;
          const pr = typeof data[`seatPrice${mod.key}`] === "number"
            ? data[`seatPrice${mod.key}`]
            : 0;

          nextSeats[mod.key] = { included: inc, price: pr };
          saved[`seatIncluded${mod.key}`] = inc;
          saved[`seatPrice${mod.key}`] = pr;
        }

        const pQms = typeof data.priceQms === "number" ? data.priceQms : 25000;
        const dQms = typeof data.discountQms === "number" ? data.discountQms : 0;
        saved.priceQms = pQms;
        saved.discountQms = dQms;

        setSeats(nextSeats);
        setPriceQms(pQms);
        setDiscountQms(dQms);
        setLastSaved(saved);
      },
      (error) => {
        console.error("Failed to load pricing config:", error);
      }
    );

    return () => {
      unsubscribe();
    };
  }, []);

  const updateSeat = (key: string, field: "included" | "price", val: number) => {
    setSeats((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        [field]: val,
      },
    }));
  };

  const save = async () => {
    const changed: Record<string, number> = {};

    for (const mod of SEAT_MODULES) {
      const incKey = `seatIncluded${mod.key}`;
      const prKey = `seatPrice${mod.key}`;
      const curInc = seats[mod.key]?.included ?? 5;
      const curPr = seats[mod.key]?.price ?? 0;

      if (curInc !== lastSaved[incKey]) {
        changed[incKey] = curInc;
      }
      if (curPr !== lastSaved[prKey]) {
        changed[prKey] = curPr;
      }
    }

    if (priceQms !== lastSaved.priceQms) {
      changed.priceQms = priceQms;
    }
    if (discountQms !== lastSaved.discountQms) {
      changed.discountQms = discountQms;
    }

    if (Object.keys(changed).length === 0) {
      toast.info("변경된 설정이 없습니다.");
      return;
    }

    setIsSaving(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch("/api/admin/pricing", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token || ""}`,
        },
        body: JSON.stringify(changed),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "좌석 요금 설정 저장에 실패했습니다.");
      }

      setLastSaved((prev) => ({ ...prev, ...changed }));
      toast.success("좌석 요금 설정이 저장되었습니다.");
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "좌석 요금 설정 저장에 실패했습니다.";
      console.error(err);
      toast.error(message);
    } finally {
      setIsSaving(false);
    }
  };

  return {
    seats,
    updateSeat,
    priceQms,
    setPriceQms,
    discountQms,
    setDiscountQms,
    isSaving,
    save,
  };
}
