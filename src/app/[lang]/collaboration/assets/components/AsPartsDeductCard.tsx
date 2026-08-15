"use client";

import React, { useState } from "react";
import { Wrench } from "lucide-react";

export function AsPartsDeductCard() {
  const [partId, setPartId] = useState("PART-CPU-01");
  const [deductQty, setDeductQty] = useState("5");
  const [lockResult, setLockResult] = useState<string>("");
  const [loading, setLoading] = useState(false);

  const handlePessimisticLockDeduct = async () => {
    setLoading(true);
    setLockResult("");
    try {
      const res = await fetch("/api/proxy/collaboration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "AS_PARTS_DEDUCT_PESSIMISTIC_LOCK",
          payload: {
            partId,
            deductQty: Number(deductQty),
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setLockResult("자재 차감 성공: Read Committed 하 비관적 락(SELECT FOR UPDATE) 격리 통과 완료");
    } catch (e: any) {
      setLockResult("에러: " + e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-6 shadow-sm space-y-4">
      <h2 className="text-sm font-extrabold text-gray-900 dark:text-white flex items-center gap-2">
        <Wrench className="w-5 h-5 text-indigo-600" /> AS 수리 부품 비관적 락 차감 시뮬레이터 (Pessimistic Lock)
      </h2>

      <div className="grid grid-cols-2 gap-3 text-xs">
        <div>
          <span className="text-gray-400">자재 코드</span>
          <input
            type="text"
            className="w-full border p-2 rounded bg-transparent mt-1"
            value={partId}
            onChange={(e) => setPartId(e.target.value)}
          />
        </div>
        <div>
          <span className="text-gray-400">수리 소모 수량</span>
          <input
            type="number"
            className="w-full border p-2 rounded bg-transparent mt-1"
            value={deductQty}
            onChange={(e) => setDeductQty(e.target.value)}
          />
        </div>
      </div>

      <button
        onClick={handlePessimisticLockDeduct}
        disabled={loading}
        className="w-full py-2 bg-indigo-600 text-white rounded text-xs font-bold"
      >
        {loading ? "차감 중..." : "비관적 락(SELECT FOR UPDATE) 차감 연동"}
      </button>
      {lockResult && <p className="text-xs text-indigo-600 dark:text-indigo-400 font-semibold">{lockResult}</p>}
    </div>
  );
}
