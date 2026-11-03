"use client";

import { useState } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { ShieldCheck } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { isModuleAllowed } from "@/lib/subscription/trialRule";
import { QmsScannerModal } from "./components/QmsScannerModal";

import { QmsStatsCards } from "./components/QmsStatsCards";
import { QmsInspectionsTab } from "./tabs/QmsInspectionsTab";
import { QmsNcrsTab } from "./tabs/QmsNcrsTab";
import { QmsCapasTab } from "./tabs/QmsCapasTab";
import { QmsSqmTab } from "./tabs/QmsSqmTab";
import { QmsHoldsTab } from "./tabs/QmsHoldsTab";
import { QmsFinishedGoodsTab } from "./tabs/QmsFinishedGoodsTab";
import { QmsInspectionModal } from "./modals/QmsInspectionModal";
import { QmsNcrModal } from "./modals/QmsNcrModal";
import { QmsHoldModal } from "./modals/QmsHoldModal";
import { QmsInstrumentsTab } from "./instruments/QmsInstrumentsTab";
import { QmsQueueTab } from "./tabs/QmsQueueTab";
import { QmsSpecsTab } from "./tabs/QmsSpecsTab";
import { QmsSpcTab } from "./tabs/QmsSpcTab";
import { QmsInspectionEntryModal } from "./modals/QmsInspectionEntryModal";
import { QmsSpecEditorModal } from "./modals/QmsSpecEditorModal";
import { QmsConcessionModal } from "./modals/QmsConcessionModal";
import type { QmsSpec } from "@/lib/qms/qmsSpecTypes";
import { useQmsDashboard } from "./useQmsDashboard";
import { QmsTabNav, type QmsTab } from "./components/QmsTabNav";
import { QmsHeaderActions } from "./components/QmsHeaderActions";

export default function QmsDashboardView() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [activeTab, setActiveTab] = useState<QmsTab>("inspections");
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

  const qms = useQmsDashboard({ onSpecSaved: () => { setShowSpecModal(false); setEditingSpec(null); } });
  const {
    inspections, ncrs, holds, holdsError, fetchQmsData,
    showScanner, setShowScanner, showInspModal, setShowInspModal, showNcrModal, setShowNcrModal, showHoldModal, setShowHoldModal,
    inspForm, setInspForm, ncrForm, setNcrForm, holdForm, setHoldForm,
    handleScanResult, handleCreateInspection, handleCreateNcr, handleHoldLot, handleReleaseHold, handleDisposition, handleSaveSpec,
  } = qms;

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-7xl mx-auto">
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

      <div className="qms-stats-grid">
        <QmsStatsCards inspections={inspections} ncrs={ncrs} />
      </div>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 qms-tabs-area">
        <QmsTabNav activeTab={activeTab} setActiveTab={setActiveTab} inspectionCount={inspections.length} ncrCount={ncrs.length} hasProductionModule={hasProductionModule} />

        <QmsHeaderActions
          activeTab={activeTab}
          onScan={() => setShowScanner(true)}
          onCreateInsp={() => setShowInspModal(true)}
          onCreateNcr={() => setShowNcrModal(true)}
          onCreateHold={() => setShowHoldModal(true)}
          onCreateSpec={() => {
            setEditingSpec(null);
            setShowSpecModal(true);
          }}
        />
      </div>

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
      {activeTab === "ncrs" && <QmsNcrsTab ncrs={ncrs} onDisposition={handleDisposition} onRefresh={fetchQmsData} />}
      {activeTab === "capas" && <QmsCapasTab />}
      {activeTab === "sqm" && <QmsSqmTab />}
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
      {activeTab === "spc" && <QmsSpcTab />}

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

      <QmsScannerModal isOpen={showScanner} onScan={handleScanResult} onClose={() => setShowScanner(false)} />
    </div>
  );
}
