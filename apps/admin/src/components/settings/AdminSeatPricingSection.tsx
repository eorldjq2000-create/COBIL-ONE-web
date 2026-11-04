"use client";

import React, { useState } from "react";
import { Users, Info, ShieldCheck } from "lucide-react";
import { useSeatPricing, SEAT_MODULES } from "@/hooks/useSeatPricing";
import SeatImpactNotice from "@/components/settings/SeatImpactNotice";

export default function AdminSeatPricingSection() {
  const { seats, updateSeat, priceQms, setPriceQms, discountQms, setDiscountQms, isSaving, save } = useSeatPricing();
  const [impactCount, setImpactCount] = useState(0);
  const included = Object.fromEntries(SEAT_MODULES.map((m) => [m.key, seats[m.key]?.included ?? 5]));
  const onSave = () => {
    if (impactCount > 0 && !confirm(`정원이 사용 인원보다 작아지는 회사 ${impactCount}곳이 있습니다. 그래도 저장할까요?`)) return;
    save();
  };

  return (
    <section className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm space-y-6">
      <div className="flex items-center gap-3 border-b border-neutral-100 dark:border-neutral-800 pb-4">
        <div className="p-2 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 rounded-xl">
          <Users className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-lg font-bold text-neutral-900 dark:text-white">모듈별 좌석(인원) 및 품질 요금 설정</h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            각 모듈의 기본 제공 인원과 1인 추가 요금, 품질 모듈 기본 단가를 설정합니다.
          </p>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-neutral-200 dark:border-neutral-800 text-xs font-semibold text-neutral-500 dark:text-neutral-400">
              <th className="py-3 px-3">모듈 이름</th>
              <th className="py-3 px-3 w-44">기본 포함 인원</th>
              <th className="py-3 px-3 w-52">추가 1인 월 가격(원)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {SEAT_MODULES.map((mod) => {
              const curSeat = seats[mod.key] || { included: 5, price: 0 };
              return (
                <tr key={mod.key} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/30 transition-colors">
                  <td className="py-3 px-3 font-medium text-neutral-800 dark:text-neutral-200">
                    {mod.name}
                  </td>
                  <td className="py-3 px-3">
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min="0"
                        max="1000"
                        step="1"
                        value={curSeat.included}
                        onChange={(e) => updateSeat(mod.key, "included", parseInt(e.target.value, 10) || 0)}
                        className="w-24 p-2 text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black font-mono font-bold text-neutral-900 dark:text-white"
                      />
                      <span className="text-xs text-neutral-500">명</span>
                    </div>
                  </td>
                  <td className="py-3 px-3">
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min="0"
                        max="1000000"
                        step="1000"
                        value={curSeat.price}
                        onChange={(e) => updateSeat(mod.key, "price", parseInt(e.target.value, 10) || 0)}
                        className="w-32 p-2 text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black font-mono font-bold text-indigo-600 dark:text-indigo-400"
                      />
                      <span className="text-xs text-neutral-500">원 / 월</span>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <SeatImpactNotice included={included} onCount={setImpactCount} />

      <div className="flex items-start gap-2 p-3 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/60 rounded-xl text-xs text-amber-800 dark:text-amber-300">
        <Info className="w-4 h-4 mt-0.5 flex-shrink-0" />
        <span>추가 1인 가격이 0원이면 고객 화면에 인원 추가 구매가 표시되지 않습니다.</span>
      </div>

      <div className="border-t border-neutral-200 dark:border-neutral-800 pt-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-neutral-900 dark:text-white">
          <ShieldCheck className="w-4 h-4 text-emerald-500" />
          <span>품질 관리(QMS) 모듈 단독 요금 설정</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 block">
              품질 모듈 월 기본 가격 (원)
            </label>
            <input
              type="number"
              min="0"
              step="1000"
              value={priceQms}
              onChange={(e) => setPriceQms(parseInt(e.target.value, 10) || 0)}
              className="w-full p-2.5 text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black font-mono font-bold text-emerald-600 dark:text-emerald-400"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 block">
              품질 모듈 프로모션 할인율 (%)
            </label>
            <input
              type="number"
              min="0"
              max="100"
              step="1"
              value={discountQms}
              onChange={(e) => setDiscountQms(Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0)))}
              className="w-full p-2.5 text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black font-mono font-bold text-neutral-900 dark:text-white"
            />
          </div>
        </div>
      </div>

      <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800 flex justify-end">
        <button
          onClick={onSave}
          disabled={isSaving}
          className="px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg transition-colors text-sm disabled:opacity-50"
        >
          {isSaving ? "설정 저장 중..." : "좌석 및 품질 요금 저장"}
        </button>
      </div>
    </section>
  );
}
