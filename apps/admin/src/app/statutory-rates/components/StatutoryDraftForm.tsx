'use client';

import React, { useState } from 'react';
import { StatutoryKindInputs } from './StatutoryKindInputs';
import type { StatutoryKind } from '@/lib/statutory/types';

interface Props {
  kind: StatutoryKind;
  onPreview: (payload: any) => void;
  onPublish: (draft: { effective_from: string; source_url?: string; payload: any }) => void;
  isPublishing: boolean;
  isPreviewing: boolean;
}

export function StatutoryDraftForm({
  kind,
  onPreview,
  onPublish,
  isPublishing,
  isPreviewing,
}: Props) {
  const [effectiveFrom, setEffectiveFrom] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');

  const [pensionRate, setPensionRate] = useState('0.0475');
  const [pensionCap, setPensionCap] = useState('6590000');
  const [pensionFloor, setPensionFloor] = useState('410000');

  const [healthRate, setHealthRate] = useState('0.03595');
  const [ltcRate, setLtcRate] = useState('0.1314');

  const [workerEiRate, setWorkerEiRate] = useState('0.009');
  const [eiStabRate, setEiStabRate] = useState('0.0025');

  const [hourlyWage, setHourlyWage] = useState('10030');
  const [rawJsonPayload, setRawJsonPayload] = useState('{}');

  function assemblePayload(): any {
    switch (kind) {
      case 'nps':
        return {
          pensionRate: Number(pensionRate),
          pensionCap: Number(pensionCap),
          pensionFloor: Number(pensionFloor),
        };
      case 'nhis':
        return {
          healthRate: Number(healthRate),
          longTermCareRate: Number(ltcRate),
        };
      case 'ei':
        return {
          workerRate: Number(workerEiRate),
          employerUnemploymentRate: Number(workerEiRate),
          employerStabilizationRate: Number(eiStabRate),
        };
      case 'min_wage':
        return {
          hourlyWage: Number(hourlyWage),
        };
      default:
        try {
          return JSON.parse(rawJsonPayload);
        } catch {
          return {};
        }
    }
  }

  return (
    <div className="bg-white border border-gray-200 rounded-lg p-5">
      <h3 className="text-base font-semibold text-gray-900 mb-4">
        새 요율 버전 초안 작성 및 검증
      </h3>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">
            적용 시작일 (YYYY-MM-DD) *
          </label>
          <input
            type="date"
            value={effectiveFrom}
            onChange={(e) => setEffectiveFrom(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-blue-500"
            required
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">
            법정 고시 출처 URL / 비고
          </label>
          <input
            type="text"
            value={sourceUrl}
            onChange={(e) => setSourceUrl(e.target.value)}
            placeholder="https://law.go.kr/... 또는 보건복지부 고시 제2026-XX호"
            className="w-full px-3 py-2 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-blue-500"
          />
        </div>
      </div>

      <StatutoryKindInputs
        kind={kind}
        pensionRate={pensionRate}
        setPensionRate={setPensionRate}
        pensionCap={pensionCap}
        setPensionCap={setPensionCap}
        pensionFloor={pensionFloor}
        setPensionFloor={setPensionFloor}
        healthRate={healthRate}
        setHealthRate={setHealthRate}
        ltcRate={ltcRate}
        setLtcRate={setLtcRate}
        workerEiRate={workerEiRate}
        setWorkerEiRate={setWorkerEiRate}
        eiStabRate={eiStabRate}
        setEiStabRate={setEiStabRate}
        hourlyWage={hourlyWage}
        setHourlyWage={setHourlyWage}
        rawJsonPayload={rawJsonPayload}
        setRawJsonPayload={setRawJsonPayload}
      />

      <div className="flex gap-3">
        <button
          type="button"
          onClick={() => onPreview(assemblePayload())}
          disabled={isPreviewing}
          className="px-4 py-2 bg-indigo-50 text-indigo-700 font-medium rounded hover:bg-indigo-100 disabled:opacity-50 text-sm"
        >
          {isPreviewing ? '미리보기 계산 중...' : '검증 및 미리보기'}
        </button>

        <button
          type="button"
          onClick={() => {
            if (!effectiveFrom) {
              alert('적용 시작일을 입력해주세요.');
              return;
            }
            onPublish({
              effective_from: effectiveFrom,
              source_url: sourceUrl,
              payload: assemblePayload(),
            });
          }}
          disabled={isPublishing || !effectiveFrom}
          className="px-4 py-2 bg-blue-600 text-white font-medium rounded hover:bg-blue-700 disabled:opacity-50 text-sm"
        >
          {isPublishing ? '발행 처리 중...' : '새 버전 공식 발행 (불변)'}
        </button>
      </div>
    </div>
  );
}
