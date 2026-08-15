"use client";

import React, { useState } from "react";
import { UserMinus } from "lucide-react";

export function ResignationMigrationCard() {
  const [empId, setEmpId] = useState("EMP-LEAVER");
  const [succId, setSuccId] = useState("EMP-SUCCESSOR");
  const [migResult, setMigResult] = useState<string>("");
  const [loading, setLoading] = useState(false);

  const handleApproveMigration = async () => {
    setLoading(true);
    setMigResult("");
    try {
      const res = await fetch("/api/proxy/collaboration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "APPROVE_RESIGNATION_AUTO_MIGRATION",
          payload: {
            resignationData: {
              employee_id: empId,
              successor_id: succId,
            },
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setMigResult(`사직 승인 완료 및 계약 권한 이양 성공 (이양된 계약: ${data.migratedCount}건, 감사로그 적재 완료)`);
    } catch (e: any) {
      setMigResult("에러: " + e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-6 shadow-sm space-y-4">
      <h2 className="text-sm font-extrabold text-gray-900 dark:text-white flex items-center gap-2">
        <UserMinus className="w-5 h-5 text-indigo-600" /> 퇴직 승인 시 계약 권한 자동 이양 (민법 제660조)
      </h2>

      <div className="grid grid-cols-2 gap-3 text-xs">
        <div>
          <span className="text-gray-400">퇴사 예정자 사번</span>
          <input
            type="text"
            className="w-full border p-2 rounded bg-transparent mt-1"
            value={empId}
            onChange={(e) => setEmpId(e.target.value)}
          />
        </div>
        <div>
          <span className="text-gray-400">인수 인계자 사번</span>
          <input
            type="text"
            className="w-full border p-2 rounded bg-transparent mt-1"
            value={succId}
            onChange={(e) => setSuccId(e.target.value)}
          />
        </div>
      </div>

      <button
        onClick={handleApproveMigration}
        disabled={loading}
        className="w-full py-2 bg-indigo-600 text-white rounded text-xs font-bold"
      >
        {loading ? "처리 중..." : "사직 최종 승인 및 비차단 자동 이양 실행"}
      </button>
      {migResult && <p className="text-xs text-indigo-600 dark:text-indigo-400 font-semibold">{migResult}</p>}
    </div>
  );
}
