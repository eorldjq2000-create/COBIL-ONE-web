'use client';

import React from 'react';
import type { StatutoryPreviewItem } from '@/lib/statutory/types';

interface Props {
  preview: StatutoryPreviewItem[];
}

const numFmt = new Intl.NumberFormat('ko-KR');

export function StatutoryPreviewTable({ preview }: Props) {
  if (!preview || preview.length === 0) return null;

  return (
    <div className="mt-6 border border-indigo-200 bg-indigo-50/30 rounded-lg p-5">
      <h4 className="text-base font-semibold text-indigo-900 mb-2">
        샘플 급여 5건 모의 계산 비교 (현행 vs 새 버전 초안)
      </h4>
      <p className="text-xs text-gray-600 mb-4">
        새 요율이 발행될 경우 근로자 총 공제액 변동을 사전 검증합니다.
      </p>

      <div className="overflow-x-auto bg-white border border-indigo-100 rounded">
        <table className="min-w-full divide-y divide-gray-200 text-sm">
          <thead className="bg-gray-50 text-gray-700">
            <tr>
              <th className="px-3 py-2 text-left">월 기본급</th>
              <th className="px-3 py-2 text-right">현행 총 공제액</th>
              <th className="px-3 py-2 text-right">새 버전 총 공제액</th>
              <th className="px-3 py-2 text-right">차액 (원)</th>
              <th className="px-3 py-2 text-right">국민연금 변동</th>
              <th className="px-3 py-2 text-right">건강보험 변동</th>
              <th className="px-3 py-2 text-right">장기요양 변동</th>
              <th className="px-3 py-2 text-right">고용보험 변동</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {preview.map((item) => {
              const diffText =
                item.diff > 0
                  ? `+${numFmt.format(item.diff)}원`
                  : item.diff < 0
                  ? `${numFmt.format(item.diff)}원`
                  : '0원';

              const diffClass =
                item.diff > 0
                  ? 'text-red-600 font-semibold'
                  : item.diff < 0
                  ? 'text-blue-600 font-semibold'
                  : 'text-gray-500';

              return (
                <tr key={item.salary} className="hover:bg-gray-50">
                  <td className="px-3 py-2 font-medium">{numFmt.format(item.salary)}원</td>
                  <td className="px-3 py-2 text-right">{numFmt.format(item.currentDeduction)}원</td>
                  <td className="px-3 py-2 text-right font-semibold text-indigo-700">
                    {numFmt.format(item.proposedDeduction)}원
                  </td>
                  <td className={`px-3 py-2 text-right ${diffClass}`}>{diffText}</td>
                  <td className="px-3 py-2 text-right text-xs text-gray-600">
                    {numFmt.format(item.breakdown.nationalPension.proposed)}원
                  </td>
                  <td className="px-3 py-2 text-right text-xs text-gray-600">
                    {numFmt.format(item.breakdown.healthInsurance.proposed)}원
                  </td>
                  <td className="px-3 py-2 text-right text-xs text-gray-600">
                    {numFmt.format(item.breakdown.longTermCare.proposed)}원
                  </td>
                  <td className="px-3 py-2 text-right text-xs text-gray-600">
                    {numFmt.format(item.breakdown.employmentInsurance.proposed)}원
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
