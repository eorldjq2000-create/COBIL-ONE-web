'use client';

import React from 'react';
import type { StatutoryVersionDoc } from '@/lib/statutory/types';

interface Props {
  versions: StatutoryVersionDoc[];
  isLoading: boolean;
}

const kstDateFormat = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

export function StatutoryVersionTable({ versions, isLoading }: Props) {
  if (isLoading) {
    return <div className="p-6 text-center text-gray-500">버전 이력을 불러오는 중...</div>;
  }

  if (!versions || versions.length === 0) {
    return (
      <div className="p-6 text-center text-gray-400 bg-gray-50 rounded border border-gray-200">
        등록된 발행 버전이 없습니다. (현재 시스템은 코드 번들 기본값을 사용 중입니다)
      </div>
    );
  }

  return (
    <div className="overflow-x-auto border border-gray-200 rounded-lg">
      <table className="min-w-full divide-y divide-gray-200 text-sm">
        <thead className="bg-gray-50">
          <tr>
            <th className="px-4 py-3 text-left font-medium text-gray-700">적용 시작일</th>
            <th className="px-4 py-3 text-left font-medium text-gray-700">설정 내용 요약</th>
            <th className="px-4 py-3 text-left font-medium text-gray-700">발행자</th>
            <th className="px-4 py-3 text-left font-medium text-gray-700">발행 일시 (KST)</th>
            <th className="px-4 py-3 text-left font-medium text-gray-700">무결성 해시 (SHA-256)</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-200 bg-white">
          {versions.map((v) => {
            let publishedText = '-';
            try {
              if (v.published_at) {
                publishedText = kstDateFormat.format(new Date(v.published_at));
              }
            } catch {
              publishedText = v.published_at;
            }

            return (
              <tr key={v.effective_from} className="hover:bg-gray-50">
                <td className="px-4 py-3 font-semibold text-blue-600">{v.effective_from}</td>
                <td className="px-4 py-3 text-gray-800 font-mono text-xs max-w-xs truncate">
                  {JSON.stringify(v.payload)}
                </td>
                <td className="px-4 py-3 text-gray-600">{v.published_by}</td>
                <td className="px-4 py-3 text-gray-500">{publishedText}</td>
                <td className="px-4 py-3 text-gray-400 font-mono text-xs" title={v.sha256}>
                  {v.sha256 ? `${v.sha256.slice(0, 10)}...` : '-'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
