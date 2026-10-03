"use client";

import React, { useState, useEffect } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import {
  ShieldCheck,
  QrCode,
  Plus,
  Lock,
  Sparkles,
  BookOpen,
} from "lucide-react";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { isModuleAllowed } from "@/lib/subscription/trialRule";
import { useGuideTour } from "@/contexts/GuideTourContext";
import ModalPortal from "@/components/common/ModalPortal";

import { QmsStatsCards } from "./components/QmsStatsCards";
import { QmsInspectionsTab } from "./tabs/QmsInspectionsTab";
import { QmsNcrsTab } from "./tabs/QmsNcrsTab";
import { QmsHoldsTab } from "./tabs/QmsHoldsTab";
import { QmsFinishedGoodsTab } from "./tabs/QmsFinishedGoodsTab";
import { QmsInspectionModal } from "./modals/QmsInspectionModal";
import { QmsNcrModal } from "./modals/QmsNcrModal";
import { QmsHoldModal } from "./modals/QmsHoldModal";
import { QmsInstrumentsTab } from "./instruments/QmsInstrumentsTab";
import { QmsQueueTab } from "./tabs/QmsQueueTab";
import { QmsSpecsTab } from "./tabs/QmsSpecsTab";
import { QmsInspectionEntryModal } from "./modals/QmsInspectionEntryModal";
import { QmsSpecEditorModal } from "./modals/QmsSpecEditorModal";
import { QmsConcessionModal } from "./modals/QmsConcessionModal";
import type { QmsSpec } from "@/lib/qms/qmsSpecTypes";
import { apiFetch } from "@/lib/apiClient";
import {
  parseQmsList,
  buildDispositionRequest,
  buildInspectionRequest,
  buildReleaseHoldRequest,
} from "./qmsDashboardData";

const MobileBarcodeScanner = dynamic(
  () => import("@/components/mobile/MobileBarcodeScanner"),
  { ssr: false }
);

export default function QmsDashboardView() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const { startTour, openManual } = useGuideTour();
  const [activeTab, setActiveTab] = useState<
    "queue" | "inspections" | "ncrs" | "holds" | "instruments" | "finishedGoods" | "specs"
  >("inspections");
  const [selectedQueueInsp, setSelectedQueueInsp] = useState<Record<string, unknown> | null>(null);
  const [showEntryModal, setShowEntryModal] = useState(false);
  const [showSpecModal, setShowSpecModal] = useState(false);
  const [editingSpec, setEditingSpec] = useState<QmsSpec | null>(null);
  const [concessionInsp, setConcessionInsp] = useState<Record<string, unknown> | null>(null);

  const u = appUser as Record<string, unknown> | null | undefined;
  const hasProductionModule = Boolean(
    isModuleAllowed({
      subscriptionStatus: appUser?.subscriptionStatus,
      trial_ends_at: u?.trial_ends_at,
      created_at: u?.created_at,
      subscription_end_date: u?.subscription_end_date,
      moduleStatus: appUser?.activeModules?.production?.status,
      role: appUser?.role,
    })
  );

  const [inspections, setInspections] = useState<any[]>([]);
  const [ncrs, setNcrs] = useState<any[]>([]);
  const [holds, setHolds] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  // 모달 제어
  const [showScanner, setShowScanner] = useState(false);
  const [showInspModal, setShowInspModal] = useState(false);
  const [showNcrModal, setShowNcrModal] = useState(false);
  const [showHoldModal, setShowHoldModal] = useState(false);

  // 폼 상태
  const [inspForm, setInspForm] = useState({
    inspection_type: "INCOMING",
    item_code: "",
    item_name: "",
    lot_number: "",
    lot_size: "" as number | string,
    sample_size: 50,
    defect_count: 0,
    notes: "",
  });

  const [ncrForm, setNcrForm] = useState({
    title: "",
    source: "INCOMING_INSPECTION",
    item_code: "",
    item_name: "",
    lot_number: "",
    affected_qty: 1,
    defect_description: "",
  });

  const [holdForm, setHoldForm] = useState({
    lot_id: "",
    hold_qty: 1,
    reason: "품질 검사 불합격 긴급 격리",
  });

  const [holdsError, setHoldsError] = useState<boolean | 'forbidden' | 'unsubscribed'>(false);

  const fetchQmsData = async () => {
    setLoading(true);
    try {
      const [inspRes, ncrRes, holdsRes] = await Promise.all([
        fetch("/api/qms/inspections"),
        fetch("/api/qms/ncrs"),
        fetch("/api/qms/lots/holds").catch(() => null),
      ]);

      if (inspRes.ok) {
        const data = await inspRes.json();
        setInspections(parseQmsList(data));
      }
      if (ncrRes.ok) {
        const data = await ncrRes.json();
        setNcrs(parseQmsList(data));
      }
      if (holdsRes && holdsRes.ok) {
        const data = await holdsRes.json();
        setHolds(parseQmsList(data));
        setHoldsError(false);
      } else {
        const d = holdsRes?.status === 403 ? await holdsRes.json().catch(() => null) : null;
        const e = d?.error;
        setHoldsError(e === '품질 권한이 없습니다.' ? 'forbidden' : typeof e === 'string' && /is not subscribed/.test(e) ? 'unsubscribed' : true);
      }
    } catch (err) {
      console.error("QMS data fetch failed", err);
      setHoldsError(true);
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
    setInspForm((prev) => ({ ...prev, lot_number: decodedText }));
    setNcrForm((prev) => ({ ...prev, lot_number: decodedText }));
    setHoldForm((prev) => ({ ...prev, lot_id: decodedText }));
  };

  const handleCreateInspection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspForm.item_code) {
      toast.error(t("품목 코드를 입력하세요."));
      return;
    }
    try {
      const req = buildInspectionRequest(inspForm);
      const res = await fetch(req.url, {
        method: req.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(req.body),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "검사 등록 실패");
      }
      toast.success(t("품질 검사가 등록 및 판정되었습니다."));
      setShowInspModal(false);
      fetchQmsData();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleCreateNcr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ncrForm.title || !ncrForm.item_code) {
      toast.error(t("필수 정보를 입력하세요."));
      return;
    }
    try {
      const res = await fetch("/api/qms/ncrs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: ncrForm.title,
          source: ncrForm.source,
          item: { matCode: ncrForm.item_code, itemName: ncrForm.item_name || ncrForm.item_code },
          lot: { lot_number: ncrForm.lot_number || "LOT-DEFAULT" },
          affected_qty: Number(ncrForm.affected_qty),
          defect_description: ncrForm.defect_description,
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "NCR 발행 실패");
      }
      toast.success(t("부적합 보고서(NCR)가 발행되었습니다."));
      setShowNcrModal(false);
      fetchQmsData();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleHoldLot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!holdForm.lot_id) {
      toast.error(t("격리할 LOT 번호를 입력하세요."));
      return;
    }
    try {
      const res = await fetch("/api/qms/lots/holds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lot_id: holdForm.lot_id,
          hold_qty: Number(holdForm.hold_qty),
          reason: holdForm.reason,
          action: "HOLD",
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(res.status === 403 && data.error === '품질 권한이 없습니다.' ? t('품질 권한이 없습니다') : (data.error || "LOT 보류 처리 실패"));
      }
      toast.success(t("LOT가 안전하게 격리 보류(Hold) 처리되었습니다."));
      setShowHoldModal(false);
      fetchQmsData();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleReleaseHold = async (lotId: string, holdId: string) => {
    try {
      const req = buildReleaseHoldRequest(lotId, holdId);
      const res = await fetch(req.url, {
        method: req.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(req.body),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(res.status === 403 && data.error === '품질 권한이 없습니다.' ? t('품질 권한이 없습니다') : (data.error || "보류 해제 실패"));
      }
      toast.success(t("LOT 보류 상태가 정상 해제되었습니다."));
      fetchQmsData();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleDisposition = async (ncrId: string, action: string) => {
    try {
      const req = buildDispositionRequest(ncrId, action, 1, "품질 관리자 현장 승인 처분");
      const res = await fetch(req.url, {
        method: req.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(req.body),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "처분 실패");
      }
      toast.success(t(`NCR 처분(${action})이 안전하게 승인되었습니다.`));
      fetchQmsData();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleSaveSpec = async (payload: Partial<QmsSpec>) => {
    const res = await apiFetch("/api/qms/specs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || t("기준서 저장 실패"));
      (err as { code?: string; active_spec_id?: string }).code = data.code;
      (err as { code?: string; active_spec_id?: string }).active_spec_id = data.active_spec_id;
      throw err;
    }
    toast.success(t("기준서가 저장되었습니다."));
    setShowSpecModal(false);
    setEditingSpec(null);
  };

  const handleStartQmsTour = () => {
    startTour([
      {
        targetSelector: ".qms-header-box",
        title: t("ISO 9001 / IATF 16949 품질 보증 센터"),
        description: t("원자재 수입검사(IQC), 공정검사(IPQC), 출하검사(OQC) 전 과정을 통계적 샘플링(ISO 2859-1 AQL)에 따라 자동 판정하고 부적합품을 완벽하게 추적 격리합니다."),
      },
      {
        targetSelector: ".qms-stats-grid",
        title: t("실시간 품질 KPI & AQL 합격률"),
        description: t("전사 누적 검사 건수, 통계적 합격률, 미결 NCR 및 격리된 불량 LOT 현황을 실시간 모니터링합니다."),
      },
      {
        targetSelector: ".qms-tabs-area",
        title: t("3대 품질 관리 서브시스템"),
        description: t("[품질 검사 현황], [부적합품(NCR) 관리], [LOT 보류 격리 센터] 탭을 전환하여 품질 문제를 원클릭으로 조치하세요."),
      },
    ]);
  };

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-7xl mx-auto">
      {/* 1. 헤더 영역 */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-4 qms-header-box">
        <div>
          <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
            {t("품질 보증 & 부적합 관리 (QMS)")}
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            {t("ISO 2859-1 AQL 통계적 샘플링 검사, 부적합(NCR) 보고서 및 원자적 LOT 출고 격리 파이프라인")}
          </p>
        </div>
      </div>

      {/* 2. 핵심 지표 카드 */}
      <div className="qms-stats-grid">
        <QmsStatsCards inspections={inspections} ncrs={ncrs} />
      </div>

      {/* 3. 탭 네비게이션 & 액션 버튼 */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 qms-tabs-area">
        <div className="flex items-center gap-2 bg-neutral-100 dark:bg-neutral-800 p-1 rounded-lg">
          <button
            onClick={() => setActiveTab("queue")}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition ${
              activeTab === "queue"
                ? "bg-white dark:bg-neutral-700 text-indigo-600 dark:text-indigo-300 shadow"
                : "text-neutral-600 dark:text-neutral-400"
            }`}
          >
            {t("검사 대기")}
          </button>
          <button
            onClick={() => setActiveTab("inspections")}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition ${
              activeTab === "inspections"
                ? "bg-white dark:bg-neutral-700 text-indigo-600 dark:text-indigo-300 shadow"
                : "text-neutral-600 dark:text-neutral-400"
            }`}
          >
            {t("품질 검사 현황")} ({inspections.length})
          </button>
          <button
            onClick={() => setActiveTab("ncrs")}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition ${
              activeTab === "ncrs"
                ? "bg-white dark:bg-neutral-700 text-indigo-600 dark:text-indigo-300 shadow"
                : "text-neutral-600 dark:text-neutral-400"
            }`}
          >
            {t("부적합품(NCR) 관리")} ({ncrs.length})
          </button>
          <button
            onClick={() => setActiveTab("holds")}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition ${
              activeTab === "holds"
                ? "bg-white dark:bg-neutral-700 text-indigo-600 dark:text-indigo-300 shadow"
                : "text-neutral-600 dark:text-neutral-400"
            }`}
          >
            {t("LOT 보류 격리 센터")}
          </button>
          <button
            onClick={() => setActiveTab("instruments")}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition ${
              activeTab === "instruments"
                ? "bg-white dark:bg-neutral-700 text-indigo-600 dark:text-indigo-300 shadow"
                : "text-neutral-600 dark:text-neutral-400"
            }`}
          >
            {t("계측기 교정 이력")}
          </button>
          {hasProductionModule && (
            <button
              onClick={() => setActiveTab("finishedGoods")}
              className={`px-4 py-2 text-xs font-semibold rounded-md transition ${
                activeTab === "finishedGoods"
                  ? "bg-white dark:bg-neutral-700 text-indigo-600 dark:text-indigo-300 shadow"
                : "text-neutral-600 dark:text-neutral-400"
              }`}
            >
              {t("완제품 판정")}
            </button>
          )}
          <button
            onClick={() => setActiveTab("specs")}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition ${
              activeTab === "specs"
                ? "bg-white dark:bg-neutral-700 text-indigo-600 dark:text-indigo-300 shadow"
                : "text-neutral-600 dark:text-neutral-400"
            }`}
          >
            {t("검사 기준서")}
          </button>
        </div>

        <div className="flex items-center flex-wrap gap-2">
          <button
            type="button"
            onClick={handleStartQmsTour}
            className="flex items-center gap-1 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/30 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 px-3 py-1.5 rounded-lg text-xs font-bold transition border border-indigo-200 dark:border-indigo-800"
          >
            <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            {t("✨ 품질 1분 투어 ?")}
          </button>

          <button
            type="button"
            onClick={() => openManual("qms")}
            className="flex items-center gap-1 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 px-3 py-1.5 rounded-lg text-xs font-bold transition"
          >
            <BookOpen className="w-3.5 h-3.5 text-neutral-500" />
            {t("📖 ISO QMS 매뉴얼")}
          </button>

          <button
            onClick={() => setShowScanner(true)}
            className="flex items-center gap-1 bg-neutral-800 hover:bg-neutral-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition"
          >
            <QrCode className="w-4 h-4" />
            {t("현장 바코드 스캔")}
          </button>

          {activeTab === "queue" && (
            <button
              onClick={() => setShowInspModal(true)}
              className="flex items-center gap-1 bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition"
            >
              <Plus className="w-4 h-4" />
              {t("+ 대기 등록")}
            </button>
          )}

          {activeTab === "inspections" && (
            <button
              onClick={() => setShowInspModal(true)}
              className="flex items-center gap-1 bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition"
            >
              <Plus className="w-4 h-4" />
              {t("+ 검사 판정 등록")}
            </button>
          )}

          {activeTab === "ncrs" && (
            <button
              onClick={() => setShowNcrModal(true)}
              className="flex items-center gap-1 bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition"
            >
              <Plus className="w-4 h-4" />
              {t("+ NCR 부적합 발행")}
            </button>
          )}

          {activeTab === "holds" && (
            <button
              onClick={() => setShowHoldModal(true)}
              className="flex items-center gap-1 bg-rose-600 hover:bg-rose-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition"
            >
              <Lock className="w-4 h-4" />
              {t("+ LOT 보류 격리")}
            </button>
          )}

          {activeTab === "specs" && (
            <button
              onClick={() => {
                setEditingSpec(null);
                setShowSpecModal(true);
              }}
              className="flex items-center gap-1 bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition"
            >
              <Plus className="w-4 h-4" />
              {t("+ 기준서 등록")}
            </button>
          )}
        </div>
      </div>

      {/* 4. 탭별 뷰 컴포넌트 */}
      {activeTab === "queue" && (
        <QmsQueueTab
          onSelectInspection={(insp) => {
            setSelectedQueueInsp(insp);
            setShowEntryModal(true);
          }}
          onOpenCreatePendingModal={() => setShowInspModal(true)}
        />
      )}
      {activeTab === "inspections" && (
        <QmsInspectionsTab
          inspections={inspections}
          onRequestConcession={(insp) => setConcessionInsp(insp)}
        />
      )}
      {activeTab === "ncrs" && <QmsNcrsTab ncrs={ncrs} onDisposition={handleDisposition} />}
      {activeTab === "holds" && <QmsHoldsTab holds={holds} onReleaseHold={handleReleaseHold} loadError={holdsError} />}
      {activeTab === "instruments" && <QmsInstrumentsTab />}
      {activeTab === "finishedGoods" && hasProductionModule && <QmsFinishedGoodsTab />}
      {activeTab === "specs" && (
        <QmsSpecsTab
          onOpenCreateSpec={(baseSpec) => {
            setEditingSpec(baseSpec || null);
            setShowSpecModal(true);
          }}
          onViewSpec={(spec) => {
            setEditingSpec(spec);
            setShowSpecModal(true);
          }}
        />
      )}

      {/* 5. 모달 컴포넌트 */}
      <QmsInspectionModal
        isOpen={showInspModal}
        onClose={() => setShowInspModal(false)}
        inspForm={inspForm}
        setInspForm={setInspForm}
        onSubmit={handleCreateInspection}
      />

      <QmsNcrModal
        isOpen={showNcrModal}
        onClose={() => setShowNcrModal(false)}
        ncrForm={ncrForm}
        setNcrForm={setNcrForm}
        onSubmit={handleCreateNcr}
      />

      <QmsHoldModal
        isOpen={showHoldModal}
        onClose={() => setShowHoldModal(false)}
        holdForm={holdForm}
        setHoldForm={setHoldForm}
        onSubmit={handleHoldLot}
      />

      <QmsInspectionEntryModal
        isOpen={showEntryModal}
        onClose={() => {
          setShowEntryModal(false);
          setSelectedQueueInsp(null);
        }}
        inspection={selectedQueueInsp}
        onCompleted={() => {
          setShowEntryModal(false);
          setSelectedQueueInsp(null);
          fetchQmsData();
        }}
        onRequestConcession={() => {
          setConcessionInsp(selectedQueueInsp);
          setShowEntryModal(false);
        }}
      />

      <QmsSpecEditorModal
        isOpen={showSpecModal}
        onClose={() => {
          setShowSpecModal(false);
          setEditingSpec(null);
        }}
        baseSpec={editingSpec}
        onSave={handleSaveSpec}
      />

      <QmsConcessionModal
        isOpen={Boolean(concessionInsp)}
        onClose={() => setConcessionInsp(null)}
        inspection={concessionInsp}
        onSuccess={() => {
          setConcessionInsp(null);
          fetchQmsData();
        }}
      />

      {/* 바코드 스캐너 모달 */}
      {showScanner && (
        <ModalPortal>
        <div className="fixed inset-0 z-50 bg-black/80 flex flex-col items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white dark:bg-neutral-800 rounded-2xl p-4 space-y-4">
            <h3 className="font-bold text-center text-sm">{t("카메라로 LOT 바코드를 스캔하세요")}</h3>
            <MobileBarcodeScanner isOpen={showScanner} onScanSuccess={handleScanResult} onClose={() => setShowScanner(false)} />
          </div>
        </div>
        </ModalPortal>
      )}
    </div>
  );
}
