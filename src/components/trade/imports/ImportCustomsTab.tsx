'use client';

import React, { useState } from 'react';
import { toKstDateString } from '@/lib/kst';
import type { ImportShipment } from './types';
import { formatKrw } from './types';

interface ImportCustomsTabProps {
  t: (key: string) => string;
  shipment: ImportShipment;
  onUpdate: (updated: ImportShipment) => void;
}

export default function ImportCustomsTab({
  t,
  shipment,
  onUpdate,
}: ImportCustomsTabProps) {
  const current = shipment.customs;
  const [declarationNo, setDeclarationNo] = useState(current?.declaration_no || '12345-26-100001U');
  const [clearedAt, setClearedAt] = useState(current?.cleared_at || toKstDateString());
  const [duty, setDuty] = useState(current?.duty ?? 1104000);
  const [vat, setVat] = useState(current?.vat ?? 1490400);
  const [fee, setFee] = useState(current?.fee ?? 20000);
  const [hsCode, setHsCode] = useState(current?.hs_code || '8471.30-0000');
  const [customsRefInfo, setCustomsRefInfo] = useState<any | null>(null);
  const [loadingRef, setLoadingRef] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const handleLookupCustoms = async () => {
    const carg = shipment.bl_no || declarationNo;
    if (!carg || carg.length < 5) {
      setMsg(t('조회를 위해 B/L 번호 또는 수입신고번호가 필요합니다.'));
      return;
    }
    try {
      setLoadingRef(true);
      setMsg(null);
      const res = await fetch(`/api/external-apis/customs?cargNo=${encodeURIComponent(carg)}`);
      const data = await res.json();
      if (res.ok && data?.data) {
        setCustomsRefInfo(data.data);
        if (data.data.hsCode) setHsCode(data.data.hsCode);
        setMsg(t('관세청 통관 정보가 조회되었습니다.'));
      } else {
        setMsg(t('관세청 통관 정보를 찾을 수 없습니다.'));
      }
    } catch {
      setMsg(t('관세청 조회 중 오류가 발생했습니다.'));
    } finally {
      setLoadingRef(false);
    }
  };

  const handleSaveCustoms = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSaving(true);
      setMsg(null);
      const payload = {
        declaration_no: declarationNo, cleared_at: clearedAt,
        duty: Number(duty), vat: Number(vat), fee: Number(fee),
        hs_code: hsCode || undefined,
      };

      const res = await fetch(`/api/trade/imports/${shipment.id}/customs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || '통관 정보 저장 실패');
      onUpdate(data.shipment);
      setMsg(t('통관 정보가 정상 등록되고 상태가 통관완료로 변경되었습니다.'));
    } catch {
      setMsg(t('통관 정보 등록 중 오류가 발생했습니다.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white border border-gray-200 rounded-lg p-5 shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 border-b border-gray-100 pb-3">
        <div>
          <h3 className="text-base font-bold text-gray-900">{t('수입 통관 신고 및 세액 관리')}</h3>
          <p className="text-xs text-gray-500">{t('관세청 수입신고필증 상의 신고번호와 세액(관세·부가세·수수료)을 입력합니다.')}</p>
        </div>
        <button
          type="button"
          onClick={handleLookupCustoms}
          disabled={loadingRef}
          className="min-h-[44px] px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-medium rounded-lg"
        >
          {loadingRef ? t('조회 중...') : t('관세청 UNI-PASS 조회')}
        </button>
      </div>

      {msg && <div className="p-3 bg-blue-50 text-blue-700 text-sm rounded-md border border-blue-200">{msg}</div>}

      {customsRefInfo && (
        <div className="p-2.5 bg-teal-50 border border-teal-200 rounded-md text-xs text-teal-900">
          <span className="font-bold mr-2">{t('관세청 실시간 화물 통관 상태')}:</span>
          {t('처리단계')}: {customsRefInfo.prcsStts} | HS: {customsRefInfo.hsCode}
        </div>
      )}

      <form onSubmit={handleSaveCustoms} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">{t('수입신고번호')}</label>
            <input type="text" required value={declarationNo} onChange={(e) => setDeclarationNo(e.target.value)} className="w-full min-h-[44px] px-3 py-2 border border-gray-300 rounded-md text-sm font-mono" />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">{t('통관일자')}</label>
            <input type="date" required value={clearedAt} onChange={(e) => setClearedAt(e.target.value)} className="w-full min-h-[44px] px-3 py-2 border border-gray-300 rounded-md text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">{t('HS 코드')}</label>
            <input type="text" value={hsCode} onChange={(e) => setHsCode(e.target.value)} className="w-full min-h-[44px] px-3 py-2 border border-gray-300 rounded-md text-sm font-mono" />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">{t('관세 (원)')}</label>
            <input type="number" required min="0" value={duty} onChange={(e) => setDuty(Number(e.target.value))} className="w-full min-h-[44px] px-3 py-2 border border-gray-300 rounded-md text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">{t('부가세 (원) — 매입세액')}</label>
            <input type="number" required min="0" value={vat} onChange={(e) => setVat(Number(e.target.value))} className="w-full min-h-[44px] px-3 py-2 border border-gray-300 rounded-md text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">{t('통관 수수료 (원)')}</label>
            <input type="number" required min="0" value={fee} onChange={(e) => setFee(Number(e.target.value))} className="w-full min-h-[44px] px-3 py-2 border border-gray-300 rounded-md text-sm" />
          </div>
        </div>

        <div className="bg-gray-50 p-3 rounded-lg border border-gray-200 text-xs text-gray-700 space-y-1">
          <div className="flex justify-between">
            <span>{t('입고원가 가산 합계 (관세 + 통관수수료)')}:</span>
            <span className="font-bold text-blue-700">{formatKrw(duty + fee)}</span>
          </div>
          <div className="flex justify-between text-gray-500">
            <span>{t('부가세 (매입세액 공제 대상 - 재고원가 제외)')}:</span>
            <span>{formatKrw(vat)}</span>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button type="submit" disabled={saving} className="min-h-[44px] px-5 py-2 bg-teal-600 hover:bg-teal-700 text-white text-sm font-medium rounded-lg disabled:opacity-50">
            {saving ? t('처리 중...') : t('통관 신고 및 세액 확정 (CLEARED)')}
          </button>
        </div>
      </form>
    </div>
  );
}
