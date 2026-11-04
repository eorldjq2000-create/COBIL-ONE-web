'use client';

import React from 'react';
import type { StatutoryKind } from '@/lib/statutory/types';

interface Props {
  kind: StatutoryKind;
  pensionRate: string;
  setPensionRate: (v: string) => void;
  pensionCap: string;
  setPensionCap: (v: string) => void;
  pensionFloor: string;
  setPensionFloor: (v: string) => void;
  healthRate: string;
  setHealthRate: (v: string) => void;
  ltcRate: string;
  setLtcRate: (v: string) => void;
  workerEiRate: string;
  setWorkerEiRate: (v: string) => void;
  eiStabRate: string;
  setEiStabRate: (v: string) => void;
  hourlyWage: string;
  setHourlyWage: (v: string) => void;
  rawJsonPayload: string;
  setRawJsonPayload: (v: string) => void;
}

export function StatutoryKindInputs({
  kind,
  pensionRate,
  setPensionRate,
  pensionCap,
  setPensionCap,
  pensionFloor,
  setPensionFloor,
  healthRate,
  setHealthRate,
  ltcRate,
  setLtcRate,
  workerEiRate,
  setWorkerEiRate,
  eiStabRate,
  setEiStabRate,
  hourlyWage,
  setHourlyWage,
  rawJsonPayload,
  setRawJsonPayload,
}: Props) {
  if (kind === 'nps') {
    return (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4 p-4 bg-gray-50 rounded">
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">근로자 요율 (소수)</label>
          <input
            type="number"
            step="0.0001"
            value={pensionRate}
            onChange={(e) => setPensionRate(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">기준소득 상한액 (원)</label>
          <input
            type="number"
            value={pensionCap}
            onChange={(e) => setPensionCap(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">기준소득 하한액 (원)</label>
          <input
            type="number"
            value={pensionFloor}
            onChange={(e) => setPensionFloor(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded text-sm"
          />
        </div>
      </div>
    );
  }

  if (kind === 'nhis') {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4 p-4 bg-gray-50 rounded">
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">건강보험료율 (예: 0.03595)</label>
          <input
            type="number"
            step="0.0001"
            value={healthRate}
            onChange={(e) => setHealthRate(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">장기요양보험료율 (예: 0.1314)</label>
          <input
            type="number"
            step="0.0001"
            value={ltcRate}
            onChange={(e) => setLtcRate(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded text-sm"
          />
        </div>
      </div>
    );
  }

  if (kind === 'ei') {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4 p-4 bg-gray-50 rounded">
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">근로자 실업급여 요율 (0.009)</label>
          <input
            type="number"
            step="0.0001"
            value={workerEiRate}
            onChange={(e) => setWorkerEiRate(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">사업주 고용안정·직능 요율 (0.0025)</label>
          <input
            type="number"
            step="0.0001"
            value={eiStabRate}
            onChange={(e) => setEiStabRate(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded text-sm"
          />
        </div>
      </div>
    );
  }

  if (kind === 'min_wage') {
    return (
      <div className="mb-4 p-4 bg-gray-50 rounded">
        <label className="block text-xs font-medium text-gray-700 mb-1">시간당 최저임금 (원)</label>
        <input
          type="number"
          value={hourlyWage}
          onChange={(e) => setHourlyWage(e.target.value)}
          className="w-full max-w-xs px-3 py-2 border border-gray-300 rounded text-sm"
        />
      </div>
    );
  }

  return (
    <div className="mb-4">
      <label className="block text-xs font-medium text-gray-700 mb-1">상세 설정 페이로드 (JSON)</label>
      <textarea
        rows={5}
        value={rawJsonPayload}
        onChange={(e) => setRawJsonPayload(e.target.value)}
        className="w-full font-mono text-xs px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-blue-500"
      />
    </div>
  );
}
