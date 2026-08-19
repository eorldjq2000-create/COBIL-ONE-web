"use client";

import React, { useState, useEffect } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  ShieldCheck,
  AlertTriangle,
  Lock,
  Unlock,
  QrCode,
  Plus,
  CheckCircle2,
  XCircle,
  FileText,
  Activity,
  Boxes,
  Sparkles,
  BookOpen,
  ShieldAlert,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import { toast } from 'sonner';

const MobileBarcodeScanner = dynamic(() => import('@/components/mobile/MobileBarcodeScanner'), {
  ssr: false,
});
import HelpTooltip from '@/components/common/HelpTooltip';
import { useGuideTour } from '@/contexts/GuideTourContext';
import { isDocumentAccessible } from '@/lib/retentionAccess';

export default function QmsDashboardView() {
  const { t } = useLanguage();
  const { startTour, openManual } = useGuideTour();
  const [activeTab, setActiveTab] = useState<'inspections' | 'ncrs' | 'holds'>('inspections');

  const [inspections, setInspections] = useState<any[]>([]);
  const [ncrs, setNcrs] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  // 모달 제어
  const [showScanner, setShowScanner] = useState(false);
  const [showInspModal, setShowInspModal] = useState(false);
  const [showNcrModal, setShowNcrModal] = useState(false);
  const [showHoldModal, setShowHoldModal] = useState(false);

  // 폼 상태
  const [inspForm, setInspForm] = useState({
    inspection_type: 'INCOMING',
    item_code: '',
    item_name: '',
    lot_number: '',
    sample_size: 50,
    defect_count: 0,
    notes: '',
  });

  const [ncrForm, setNcrForm] = useState({
    title: '',
    source: 'INCOMING_INSPECTION',
    item_code: '',
    item_name: '',
    lot_number: '',
    affected_qty: 1,
    defect_description: '',
  });

  const [holdForm, setHoldForm] = useState({
    lot_id: '',
    hold_qty: 1,
    reason: '품질 검사 불합격 긴급 격리',
  });

  const fetchQmsData = async () => {
    setLoading(true);
    try {
      const [inspRes, ncrRes] = await Promise.all([
        fetch('/api/qms/inspections'),
        fetch('/api/qms/ncrs'),
      ]);

      if (inspRes.ok) {
        const data = await inspRes.json();
        setInspections(data.inspections || []);
      }
      if (ncrRes.ok) {
        const data = await ncrRes.json();
        setNcrs(data.ncrs || []);
      }
    } catch (err) {
      console.error('QMS data fetch failed', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchQmsData();
  }, []);

  const handleScanResult = (decodedText: string) => {
    toast.success(t(`바코드 인식 완료: ${decodedText}`));
    setShowScanner(false);
    setInspForm(prev => ({ ...prev, lot_number: decodedText }));
    setNcrForm(prev => ({ ...prev, lot_number: decodedText }));
    setHoldForm(prev => ({ ...prev, lot_id: decodedText }));
  };

  const handleCreateInspection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspForm.item_code) {
      toast.error(t('품목 코드를 입력하세요.'));
      return;
    }
    try {
      const res = await fetch('/api/qms/inspections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inspection_type: inspForm.inspection_type,
          item: { matCode: inspForm.item_code, itemName: inspForm.item_name || inspForm.item_code },
          lot: { lot_number: inspForm.lot_number || 'LOT-DEFAULT' },
          sample_size: Number(inspForm.sample_size),
          defect_count: Number(inspForm.defect_count),
          notes: inspForm.notes,
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || '검사 등록 실패');
      }
      toast.success(t('품질 검사가 등록 및 판정되었습니다.'));
      setShowInspModal(false);
      fetchQmsData();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleCreateNcr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ncrForm.title || !ncrForm.item_code) {
      toast.error(t('필수 정보를 입력하세요.'));
      return;
    }
    try {
      const res = await fetch('/api/qms/ncrs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: ncrForm.title,
          source: ncrForm.source,
          item: { matCode: ncrForm.item_code, itemName: ncrForm.item_name || ncrForm.item_code },
          lot: { lot_number: ncrForm.lot_number || 'LOT-DEFAULT' },
          affected_qty: Number(ncrForm.affected_qty),
          defect_description: ncrForm.defect_description,
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'NCR 발행 실패');
      }
      toast.success(t('부적합품 보고서(NCR)가 발행되었습니다.'));
      setShowNcrModal(false);
      fetchQmsData();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleApplyHold = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!holdForm.lot_id) {
      toast.error(t('LOT ID를 입력하세요.'));
      return;
    }
    try {
      const res = await fetch('/api/qms/lots/holds', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lot_id: holdForm.lot_id,
          hold_qty: Number(holdForm.hold_qty),
          reason: holdForm.reason,
          action: 'HOLD',
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || '보류 격리 실패');
      }
      toast.success(t('LOT 보류 격리가 완료되었습니다.'));
      setShowHoldModal(false);
      fetchQmsData();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleStartQmsTour = () => {
    startTour([
      {
        title: t("🛡️ 스마트 품질관리 (QMS) 1분 가이드"),
        description: t("ISO 9001 및 ISO 2859-1 표준에 따른 수입, 공정, 출하 전수/샘플링 검사 시스템입니다."),
        moduleKey: "qms",
      },
      {
        title: t("🔍 바코드 스캔 & AQL 판정"),
        description: t("현장 모바일 카메라 바코드 스캐너를 통해 원자재/LOT를 즉시 식별하고, 불량 개수를 입력하여 원터치 합격/불합격을 판정합니다."),
        moduleKey: "qms",
      },
      {
        title: t("⚠️ 부적합(NCR) & 50개 초과 결재 자동 상정"),
        description: t("불합격품 발생 시 반품, 폐기, 재작업, 특채 4대 처분을 진행하며 50개 초과 시 자동으로 대표이사 결재선에 상정됩니다."),
        moduleKey: "qms",
      },
      {
        title: t("🔒 LOT 보류 격리 (Quality Hold)"),
        description: t("품질 이상이 감지된 LOT는 원터치로 격리 보류하여 출하 및 생산 투입을 전면 차단합니다."),
        moduleKey: "qms",
      },
    ]);
  };

  return (
    <div className="w-full h-full p-6 space-y-6 overflow-y-auto bg-neutral-50 dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100">
      {/* 1. 상단 통계 지표 카드 */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-neutral-800 p-4 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm flex items-center gap-4">
          <div className="p-3 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 rounded-lg">
            <Activity className="w-6 h-6" />
          </div>
          <div>
            <div className="text-xs text-neutral-500 flex items-center gap-1">
              <span>{t('총 검사 건수')}</span>
              <HelpTooltip text={t('수입, 공정, 출하 전 단계에 걸쳐 등록된 총 검사 건수입니다.')} />
            </div>
            <div className="text-xl font-bold font-mono">{inspections.length}건</div>
          </div>
        </div>

        <div className="bg-white dark:bg-neutral-800 p-4 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm flex items-center gap-4">
          <div className="p-3 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 rounded-lg">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div>
            <div className="text-xs text-neutral-500 flex items-center gap-1">
              <span>{t('합격률 (AQL 기준)')}</span>
              <HelpTooltip
                title={t('ISO 2859-1 AQL')}
                text={t('ISO 2859-1 샘플링 검사 규격에 따라 허용 불량 개수(Ac) 이하로 최종 합격(PASS) 판정된 비율입니다.')}
              />
            </div>
            <div className="text-xl font-bold font-mono text-emerald-600 dark:text-emerald-400">
              {inspections.length > 0
                ? Math.round((inspections.filter(i => i.judgment === 'PASS').length / inspections.length) * 100)
                : 100}
              %
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-neutral-800 p-4 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm flex items-center gap-4">
          <div className="p-3 bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 rounded-lg">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div>
            <div className="text-xs text-neutral-500 flex items-center gap-1">
              <span>{t('발행된 NCR')}</span>
              <HelpTooltip
                title={t('부적합품 보고서 (NCR)')}
                text={t('기준 미달 부적합품 발생 시 발행되며 반품, 폐기, 재작업, 특채 4대 처분 절차를 거칩니다.')}
              />
            </div>
            <div className="text-xl font-bold font-mono text-amber-600 dark:text-amber-400">{ncrs.length}건</div>
          </div>
        </div>

        <div className="bg-white dark:bg-neutral-800 p-4 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm flex items-center gap-4">
          <div className="p-3 bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 rounded-lg">
            <Lock className="w-6 h-6" />
          </div>
          <div>
            <div className="text-xs text-neutral-500 flex items-center gap-1">
              <span>{t('격리 보류 LOT')}</span>
              <HelpTooltip
                title={t('LOT 보류 격리 (Hold)')}
                text={t('품질 불합격으로 인해 출하 및 공정 투입이 전면 차단된 격리 재고 수량입니다.')}
              />
            </div>
            <div className="text-xl font-bold font-mono text-rose-600 dark:text-rose-400">
              {inspections.filter(i => i.status === 'NCR_TRIGGERED').length}건
            </div>
          </div>
        </div>
      </div>

      {/* 2. 네비게이션 탭 & 액션 바 */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-3">
        <div className="flex bg-neutral-200 dark:bg-neutral-800 p-1 rounded-lg">
          <button
            onClick={() => setActiveTab('inspections')}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition ${
              activeTab === 'inspections'
                ? 'bg-white dark:bg-neutral-700 text-indigo-600 dark:text-indigo-300 shadow'
                : 'text-neutral-600 dark:text-neutral-400'
            }`}
          >
            {t('품질 검사 현황')} ({inspections.length})
          </button>
          <button
            onClick={() => setActiveTab('ncrs')}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition ${
              activeTab === 'ncrs'
                ? 'bg-white dark:bg-neutral-700 text-indigo-600 dark:text-indigo-300 shadow'
                : 'text-neutral-600 dark:text-neutral-400'
            }`}
          >
            {t('부적합품(NCR) 관리')} ({ncrs.length})
          </button>
          <button
            onClick={() => setActiveTab('holds')}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition ${
              activeTab === 'holds'
                ? 'bg-white dark:bg-neutral-700 text-indigo-600 dark:text-indigo-300 shadow'
                : 'text-neutral-600 dark:text-neutral-400'
            }`}
          >
            {t('LOT 보류 격리 센터')}
          </button>
        </div>

        <div className="flex items-center flex-wrap gap-2">
          {/* 가이드 투어 & 매뉴얼 버튼 */}
          <button
            type="button"
            onClick={handleStartQmsTour}
            className="flex items-center gap-1 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/30 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 px-3 py-1.5 rounded-lg text-xs font-bold transition border border-indigo-200 dark:border-indigo-800"
          >
            <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            {t('✨ 품질 1분 투어 ?')}
          </button>

          <button
            type="button"
            onClick={() => openManual('qms')}
            className="flex items-center gap-1 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 px-3 py-1.5 rounded-lg text-xs font-bold transition"
          >
            <BookOpen className="w-3.5 h-3.5 text-neutral-500" />
            {t('📖 ISO QMS 매뉴얼')}
          </button>

          <button
            onClick={() => setShowScanner(true)}
            className="flex items-center gap-1 bg-neutral-800 hover:bg-neutral-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition"
          >
            <QrCode className="w-4 h-4" />
            {t('현장 바코드 스캔')}
          </button>

          {activeTab === 'inspections' && (
            <button
              onClick={() => setShowInspModal(true)}
              className="flex items-center gap-1 bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition"
            >
              <Plus className="w-4 h-4" />
              {t('+ 검사 판정 등록')}
            </button>
          )}

          {activeTab === 'ncrs' && (
            <button
              onClick={() => setShowNcrModal(true)}
              className="flex items-center gap-1 bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition"
            >
              <Plus className="w-4 h-4" />
              {t('+ NCR 부적합 발행')}
            </button>
          )}

          {activeTab === 'holds' && (
            <button
              onClick={() => setShowHoldModal(true)}
              className="flex items-center gap-1 bg-rose-600 hover:bg-rose-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition"
            >
              <Lock className="w-4 h-4" />
              {t('+ LOT 보류 격리')}
            </button>
          )}
        </div>
      </div>

      {/* 3. 탭별 메인 뷰 */}
      {activeTab === 'inspections' && (
        <div className="bg-white dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 rounded-xl overflow-hidden shadow-sm">
          <table className="w-full text-left text-xs">
            <thead className="bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300">
              <tr>
                <th className="p-3">검사 번호</th>
                <th className="p-3">구분</th>
                <th className="p-3">품목명 / 코드</th>
                <th className="p-3">LOT 번호</th>
                <th className="p-3">시료수 / 불량수</th>
                <th className="p-3">판정 (ISO 2859-1)</th>
                <th className="p-3">검사 일시</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
              {inspections.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-neutral-400">
                    등록된 품질 검사 내역이 없습니다.
                  </td>
                </tr>
              ) : (
                inspections.map(i => {
                  const docDate = i.created_at || i.inspection_date || '';
                  const extensionMonths = Number(i.extension_months || 0);
                  const isAccessible = isDocumentAccessible({
                    documentDate: docDate,
                    extensionMonthsPurchased: extensionMonths,
                  });

                  return (
                    <tr key={i.id} className={`hover:bg-neutral-50 dark:hover:bg-neutral-700/40 transition ${!isAccessible ? 'bg-amber-50/20 dark:bg-amber-950/10' : ''}`}>
                      <td className="p-3 font-mono font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-1">
                        {!isAccessible && <Lock className="w-3.5 h-3.5 text-amber-500 shrink-0" />}
                        {i.inspection_number}
                      </td>
                      <td className="p-3 font-semibold">{i.inspection_type}</td>
                      <td className="p-3">
                        <div className={!isAccessible ? 'filter blur-[3px] select-none pointer-events-none' : ''}>{i.item?.itemName || '품목'}</div>
                        <div className="text-[10px] text-neutral-400 font-mono">{i.item?.canonicalCode}</div>
                        {!isAccessible && (
                          <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 block mt-0.5">
                            🔒 보관기간(5년) 경과 (첨부파일 잠김)
                          </span>
                        )}
                      </td>
                      <td className="p-3 font-mono">{i.lot?.lotNumber || '-'}</td>
                      <td className="p-3 font-mono">
                        {i.sample_size}개 / <span className="font-bold text-rose-500">{i.defect_count}개</span>
                      </td>
                      <td className="p-3">
                        <span
                          className={`px-2 py-0.5 text-[10px] font-bold rounded ${
                            i.judgment === 'PASS'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                              : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                          }`}
                        >
                          {i.judgment}
                        </span>
                      </td>
                      <td className="p-3 text-[11px] text-neutral-400 font-mono">
                        {String(i.created_at || '').slice(0, 16).replace('T', ' ')}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'ncrs' && (
        <div className="bg-white dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 rounded-xl overflow-hidden shadow-sm">
          <table className="w-full text-left text-xs">
            <thead className="bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300">
              <tr>
                <th className="p-3">NCR 번호</th>
                <th className="p-3">제목</th>
                <th className="p-3">대상 품목</th>
                <th className="p-3">영향 수량</th>
                <th className="p-3">처분 수량</th>
                <th className="p-3">상태</th>
                <th className="p-3">발행 일시</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
              {ncrs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-neutral-400">
                    발행된 부적합품 보고서가 없습니다.
                  </td>
                </tr>
              ) : (
                ncrs.map(n => {
                  const docDate = n.created_at || n.ncr_date || '';
                  const extensionMonths = Number(n.extension_months || 0);
                  const isAccessible = isDocumentAccessible({
                    documentDate: docDate,
                    extensionMonthsPurchased: extensionMonths,
                  });

                  return (
                    <tr key={n.id} className={`hover:bg-neutral-50 dark:hover:bg-neutral-700/40 transition ${!isAccessible ? 'bg-amber-50/20 dark:bg-amber-950/10' : ''}`}>
                      <td className="p-3 font-mono font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1">
                        {!isAccessible && <Lock className="w-3.5 h-3.5 text-amber-500 shrink-0" />}
                        {n.ncr_number}
                      </td>
                      <td className="p-3 font-semibold">
                        <div className={!isAccessible ? 'filter blur-[3px] select-none pointer-events-none' : ''}>{n.title}</div>
                        {!isAccessible && (
                          <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 block mt-0.5">
                            🔒 보관기간(5년) 경과 (첨부파일 잠김)
                          </span>
                        )}
                      </td>
                      <td className="p-3">
                        <div className={!isAccessible ? 'filter blur-[3px] select-none pointer-events-none' : ''}>{n.item?.itemName || '품목'}</div>
                        <div className="text-[10px] text-neutral-400 font-mono">{n.item?.canonicalCode}</div>
                      </td>
                      <td className="p-3 font-mono font-bold">{n.affected_qty}개</td>
                      <td className="p-3 font-mono text-indigo-600 dark:text-indigo-400">{n.disposed_qty_total || 0}개</td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 rounded">
                          {n.stage}
                        </span>
                      </td>
                      <td className="p-3 text-[11px] text-neutral-400 font-mono">
                        {String(n.created_at || '').slice(0, 16).replace('T', ' ')}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'holds' && (
        <div className="bg-white dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-3">
            <Boxes className="w-8 h-8 text-indigo-600" />
            <div>
              <h3 className="font-bold text-base">{t('LOT 보류 및 창고 격리 제어 센터')}</h3>
              <p className="text-xs text-neutral-500">
                {t('품질 불합격 또는 긴급 리콜 대상 LOT을 창고 입출고 화면에서 원자적으로 잠그거나 해제합니다.')}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            <div className="p-4 border rounded-xl dark:border-neutral-700 space-y-2 bg-neutral-50 dark:bg-neutral-900">
              <div className="font-bold text-sm flex items-center gap-2">
                <Lock className="w-4 h-4 text-rose-500" />
                {t('원터치 LOT 보류 격리')}
              </div>
              <p className="text-xs text-neutral-500">
                {t('해당 LOT을 즉시 HELD 상태로 전환하고 창고 출하를 원천 차단합니다.')}
              </p>
              <button
                onClick={() => setShowHoldModal(true)}
                className="mt-2 w-full py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-lg text-xs transition"
              >
                {t('보류 격리 실행')}
              </button>
            </div>
            <div className="p-4 border rounded-xl dark:border-neutral-700 space-y-2 bg-neutral-50 dark:bg-neutral-900">
              <div className="font-bold text-sm flex items-center gap-2">
                <Unlock className="w-4 h-4 text-emerald-500" />
                {t('LOT 보류 해제')}
              </div>
              <p className="text-xs text-neutral-500">
                {t('재검사 통과 또는 특채 승인 완료 후 LOT을 정상 출하 가능 상태로 복원합니다.')}
              </p>
              <button
                onClick={() => {
                  const lotId = prompt(t('보류 해제할 LOT ID를 입력하세요:'));
                  const holdId = prompt(t('해제할 보류 기록 ID(hold_id)를 입력하세요:'));
                  if (lotId && holdId) {
                    fetch('/api/qms/lots/holds', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ lot_id: lotId, hold_id: holdId, action: 'RELEASE' }),
                    })
                      .then(r => r.json())
                      .then(d => {
                        if (d.success) toast.success(d.message);
                        else toast.error(d.error);
                      });
                  }
                }}
                className="mt-2 w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs transition"
              >
                {t('보류 해제 실행')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 모바일 바코드 스캐너 모달 */}
      <MobileBarcodeScanner
        isOpen={showScanner}
        onClose={() => setShowScanner(false)}
        onScanSuccess={handleScanResult}
      />

      {/* 검사 등록 모달 */}
      {showInspModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-neutral-900 rounded-xl p-6 max-w-md w-full space-y-4 shadow-xl">
            <h3 className="text-lg font-bold">{t('품질 검사 판정 등록')}</h3>
            <form onSubmit={handleCreateInspection} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">{t('검사 구분')}</label>
                <select
                  value={inspForm.inspection_type}
                  onChange={e => setInspForm({ ...inspForm, inspection_type: e.target.value })}
                  className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"
                >
                  <option value="INCOMING">{t('수입 검사 (Incoming)')}</option>
                  <option value="IN_PROCESS">{t('공정 검사 (In-Process)')}</option>
                  <option value="FINAL">{t('최종 출하 검사 (Final)')}</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">{t('품목 코드')} *</label>
                <input
                  required
                  value={inspForm.item_code}
                  onChange={e => setInspForm({ ...inspForm, item_code: e.target.value })}
                  className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">{t('LOT 번호')}</label>
                <input
                  value={inspForm.lot_number}
                  onChange={e => setInspForm({ ...inspForm, lot_number: e.target.value })}
                  className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold mb-1">{t('시료수 (Sample)')}</label>
                  <input
                    type="number"
                    value={inspForm.sample_size}
                    onChange={e => setInspForm({ ...inspForm, sample_size: Number(e.target.value) })}
                    className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">{t('불량수 (Defect)')}</label>
                  <input
                    type="number"
                    value={inspForm.defect_count}
                    onChange={e => setInspForm({ ...inspForm, defect_count: Number(e.target.value) })}
                    className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowInspModal(false)}
                  className="px-4 py-2 border rounded dark:border-neutral-700"
                >
                  {t('취소')}
                </button>
                <button type="submit" className="px-4 py-2 bg-indigo-600 text-white font-bold rounded">
                  {t('등록하기')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* NCR 발행 모달 */}
      {showNcrModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-neutral-900 rounded-xl p-6 max-w-md w-full space-y-4 shadow-xl">
            <h3 className="text-lg font-bold">{t('부적합품 보고서(NCR) 발행')}</h3>
            <form onSubmit={handleCreateNcr} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">{t('부적합 제목')} *</label>
                <input
                  required
                  placeholder="예: 원자재 치수 공차 초과 건"
                  value={ncrForm.title}
                  onChange={e => setNcrForm({ ...ncrForm, title: e.target.value })}
                  className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">{t('품목 코드')} *</label>
                <input
                  required
                  value={ncrForm.item_code}
                  onChange={e => setNcrForm({ ...ncrForm, item_code: e.target.value })}
                  className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold mb-1">{t('LOT 번호')}</label>
                  <input
                    value={ncrForm.lot_number}
                    onChange={e => setNcrForm({ ...ncrForm, lot_number: e.target.value })}
                    className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">{t('영향 수량')}</label>
                  <input
                    type="number"
                    value={ncrForm.affected_qty}
                    onChange={e => setNcrForm({ ...ncrForm, affected_qty: Number(e.target.value) })}
                    className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowNcrModal(false)}
                  className="px-4 py-2 border rounded dark:border-neutral-700"
                >
                  {t('취소')}
                </button>
                <button type="submit" className="px-4 py-2 bg-amber-600 text-white font-bold rounded">
                  {t('발행하기')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* LOT 보류 모달 */}
      {showHoldModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-neutral-900 rounded-xl p-6 max-w-md w-full space-y-4 shadow-xl">
            <h3 className="text-lg font-bold flex items-center gap-2">
              <Lock className="w-5 h-5 text-rose-500" />
              {t('LOT 원자적 보류 격리')}
            </h3>
            <form onSubmit={handleApplyHold} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">{t('LOT ID')} *</label>
                <input
                  required
                  placeholder="예: LOT-202608-001"
                  value={holdForm.lot_id}
                  onChange={e => setHoldForm({ ...holdForm, lot_id: e.target.value })}
                  className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">{t('보류 격리 수량')}</label>
                <input
                  type="number"
                  value={holdForm.hold_qty}
                  onChange={e => setHoldForm({ ...holdForm, hold_qty: Number(e.target.value) })}
                  className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">{t('보류 사유')}</label>
                <input
                  value={holdForm.reason}
                  onChange={e => setHoldForm({ ...holdForm, reason: e.target.value })}
                  className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowHoldModal(false)}
                  className="px-4 py-2 border rounded dark:border-neutral-700"
                >
                  {t('취소')}
                </button>
                <button type="submit" className="px-4 py-2 bg-rose-600 text-white font-bold rounded">
                  {t('격리 실행')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
