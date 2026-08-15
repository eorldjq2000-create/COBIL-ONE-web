"use client";

import React, { useState } from "react";
import { useLanguage } from "@/contexts/LanguageContext";

export function VehicleLimitCard() {
  const { t, formatCurrency } = useLanguage();
  const [vehicleId, setVehicleId] = useState("VEHICLE-01");
  const [accumCost, setAccumCost] = useState("11000000");
  const [newExpense, setNewExpense] = useState("1500000");
  const [annualPayment, setAnnualPayment] = useState("7000000");
  const [vehicleResult, setVehicleResult] = useState<string>("");
  const [loading, setLoading] = useState(false);

  const handleCheckVehicleLimits = async () => {
    setLoading(true);
    setVehicleResult("");
    try {
      const res = await fetch("/api/proxy/collaboration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CHECK_VEHICLE_LIMITS",
          payload: {
            vehicleId,
            costDetail: {
              annual_payment: Number(annualPayment),
              insurance: 800000,
              tax: 400000,
              maintenance: 500000,
              accumulated_cost: Number(accumCost),
              new_expense: Number(newExpense),
            },
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "차량 한도 조회에 실패했습니다.");

      setVehicleResult(
        `누적비용: ${formatCurrency(data.accumulated_cost)} (${data.isCostWarning ? "🚨 1,200만 원 초과 경보!" : "정상"}) \n` +
        `감가상각 상당액: ${formatCurrency(data.calculated_depreciation_equivalent)} (${data.isDepLimitWarning ? "🚨 800만 한도 초과!" : "정상"}) \n` +
        `상세: ${data.notice}`
      );
    } catch (e: any) {
      setVehicleResult("에러: " + e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-6 shadow-sm space-y-4">
      <h2 className="text-sm font-extrabold text-gray-900 dark:text-white flex items-center gap-2">
        🚗 법인차량 비용 한도 검증 (소득세법 제33조의2)
      </h2>
      
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-[10px]">
        <div>
          <span className="text-gray-400">{t('assets.carNumber')}</span>
          <input
            type="text"
            className="w-full border p-1 rounded bg-transparent mt-0.5"
            value={vehicleId}
            onChange={(e) => setVehicleId(e.target.value)}
          />
        </div>
        <div>
          <span className="text-gray-400">기존 누적비용</span>
          <input
            type="number"
            className="w-full border p-1 rounded bg-transparent mt-0.5"
            value={accumCost}
            onChange={(e) => setAccumCost(e.target.value)}
          />
        </div>
        <div>
          <span className="text-gray-400">당기 추가지출</span>
          <input
            type="number"
            className="w-full border p-1 rounded bg-transparent mt-0.5"
            value={newExpense}
            onChange={(e) => setNewExpense(e.target.value)}
          />
        </div>
        <div>
          <span className="text-gray-400">연간 대여료/지출</span>
          <input
            type="number"
            className="w-full border p-1 rounded bg-transparent mt-0.5"
            value={annualPayment}
            onChange={(e) => setAnnualPayment(e.target.value)}
          />
        </div>
      </div>

      <button
        onClick={handleCheckVehicleLimits}
        disabled={loading}
        className="w-full py-2 bg-indigo-600 text-white rounded text-xs font-bold"
      >
        {loading ? "조회 중..." : "누적 유지비 & 감가상각 가상 대사 실행"}
      </button>
      {vehicleResult && (
        <div className="p-3 bg-neutral-50 dark:bg-neutral-850/50 rounded-lg text-xs leading-relaxed">
          {vehicleResult.split('\n').map((line, idx) => (
            <p key={idx}>{line}</p>
          ))}
        </div>
      )}
    </div>
  );
}
