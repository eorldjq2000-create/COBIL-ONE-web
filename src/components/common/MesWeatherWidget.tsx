'use client';

import React, { useEffect, useState, useRef } from 'react';
import { MesWeatherData } from '@/app/api/external-apis/weather/route';
import { SyncStatus } from '@/lib/external-apis/apiProxy';
import { isLocalInstallMode } from '@/lib/local/localMode';

interface MesWeatherWidgetProps {
  lang?: string;
  location?: string;
  onDataFetched?: (data: MesWeatherData) => void;
}

export function MesWeatherWidget({ lang = 'ko', location = '화성 스마트공장', onDataFetched }: MesWeatherWidgetProps) {
  const [data, setData] = useState<MesWeatherData | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('SYNCED');

  const texts = {
    ko: {
      title: 'MES 공장 환경 & 기상 센서',
      temp: '공장 온도',
      humidity: '상대 습도',
      airQuality: '대기 미세먼지',
      statusGood: '좋음 (정상 공정)',
      syncOk: 'KMA 실시간 동기화',
      syncDelayed: '캐시 사용 중',
      mockActive: 'Mock 센서 연동',
    },
    en: {
      title: 'MES Plant Env & Weather Sensor',
      temp: 'Plant Temp',
      humidity: 'Relative Humidity',
      airQuality: 'Air Quality (PM10)',
      statusGood: 'Good (Normal)',
      syncOk: 'KMA Real-time Synced',
      syncDelayed: 'Serving Cache',
      mockActive: 'Serving Mock Sensor',
    },
  };

  const t = lang === 'en' ? texts.en : texts.ko;
  const onDataFetchedRef = useRef(onDataFetched);
  useEffect(() => {
    onDataFetchedRef.current = onDataFetched;
  }, [onDataFetched]);

  useEffect(() => {
    if (isLocalInstallMode()) {
      setSyncStatus('MOCK_ACTIVE');
      return;
    }
    async function loadEnvData() {
      try {
        const res = await fetch(`/api/external-apis/weather?location=${encodeURIComponent(location)}`);
        const json = await res.json();
        if (json.success && json.data) {
          setData(json.data);
          setSyncStatus(json.syncStatus);
          if (onDataFetchedRef.current) onDataFetchedRef.current(json.data);
        }
      } catch {
        setSyncStatus('MOCK_ACTIVE');
      }
    }
    loadEnvData();
  }, [location]);

  return (
    <div className="p-4 bg-slate-900/90 border border-slate-800 rounded-xl text-slate-100 space-y-3 shadow-lg backdrop-blur-md">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-amber-400">🌤️</span>
          <span className="text-xs font-bold text-slate-200">{t.title}</span>
        </div>
        <span
          className={`px-2 py-0.5 rounded text-[9px] font-mono ${
            syncStatus === 'SYNCED'
              ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
              : 'bg-indigo-950 text-indigo-400 border border-indigo-800'
          }`}
        >
          {syncStatus === 'SYNCED' ? t.syncOk : syncStatus === 'DELAYED_FALLBACK' ? t.syncDelayed : t.mockActive}
        </span>
      </div>

      {data ? (
        <div className="grid grid-cols-3 gap-2 text-center pt-1">
          <div className="bg-slate-800/60 p-2 rounded-lg border border-slate-700/50">
            <div className="text-[10px] text-slate-400">{t.temp}</div>
            <div className="text-sm font-bold text-amber-400 mt-0.5">{data.tempCelsius}°C</div>
          </div>
          <div className="bg-slate-800/60 p-2 rounded-lg border border-slate-700/50">
            <div className="text-[10px] text-slate-400">{t.humidity}</div>
            <div className="text-sm font-bold text-cyan-400 mt-0.5">{data.humidityPct}%</div>
          </div>
          <div className="bg-slate-800/60 p-2 rounded-lg border border-slate-700/50">
            <div className="text-[10px] text-slate-400">{t.airQuality}</div>
            <div className="text-sm font-bold text-emerald-400 mt-0.5">{data.pm10} µg/m³</div>
          </div>
        </div>
      ) : (
        <div className="text-xs text-slate-500 py-2 text-center">Loading sensor data...</div>
      )}
    </div>
  );
}
