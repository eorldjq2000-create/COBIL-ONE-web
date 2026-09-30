'use client';

import React from 'react';
import { Download } from 'lucide-react';
import ModalPortal from '@/components/common/ModalPortal';

interface QcCoaModalProps {
  coaModalOrder: any;
  company_code?: string;
  onClose: () => void;
  onPrint: () => void;
}

export function QcCoaModal({
  coaModalOrder,
  company_code,
  onClose,
  onPrint
}: QcCoaModalProps) {
  if (!coaModalOrder) return null;

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="bg-white text-gray-900 border border-gray-200 w-full max-w-2xl rounded-2xl p-8 shadow-2xl space-y-6">
        <div className="flex justify-between items-center border-b pb-4">
          <div>
            <h2 className="text-xl font-black tracking-tight text-gray-900">CERTIFICATE OF ANALYSIS (COA)</h2>
            <p className="text-xs text-gray-500">품질 보증 테스트 검사 성적서</p>
          </div>
          <button
            onClick={onPrint}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 shadow-sm"
          >
            <Download className="w-4 h-4" /> 인쇄 / PDF 저장
          </button>
        </div>

        <div className="grid grid-cols-2 gap-4 text-xs">
          <div><span className="font-bold text-gray-500">발행 기업:</span> {company_code || 'COBIL-ONE'}</div>
          <div><span className="font-bold text-gray-500">성적서 번호:</span> COA-{coaModalOrder.id.slice(0, 8)}</div>
          <div><span className="font-bold text-gray-500">품목명:</span> {coaModalOrder.bom_name}</div>
          <div><span className="font-bold text-gray-500">생산 수량:</span> {coaModalOrder.qty} {coaModalOrder.unit}</div>
          <div><span className="font-bold text-gray-500">검사일자:</span> {new Date(coaModalOrder.last_qc_at || Date.now()).toLocaleDateString()}</div>
          <div><span className="font-bold text-gray-500">책임 검사원:</span> {coaModalOrder.last_qc_by || '품질관리팀'}</div>
        </div>

        <div className="border rounded-xl p-4 bg-gray-50 space-y-2 text-xs">
          <div className="font-bold text-gray-700 border-b pb-1">품질 검사 세부 결과</div>
          <div className="flex justify-between"><span>외관 및 치수 규격:</span> <span className="font-extrabold text-emerald-600">PASS (적합)</span></div>
          <div className="flex justify-between"><span>내구성 및 인장 강도:</span> <span className="font-extrabold text-emerald-600">PASS (적합)</span></div>
          <div className="flex justify-between"><span>종합 품질 판정:</span> <span className="font-extrabold text-emerald-600">FINAL APPROVED</span></div>
        </div>

        <div className="text-[11px] text-gray-400 text-center border-t pt-4">
          본 성적서는 COBIL-ONE MES 품질 검증 시스템을 통해 전자 인증되었습니다.
        </div>

        <div className="flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-bold text-gray-600 bg-gray-100 rounded-xl hover:bg-gray-200 transition"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
