'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import EhsSummaryBanner from '@/components/ehs/EhsSummaryBanner';
import EhsNavTabs, { EhsTabKey } from '@/components/ehs/EhsNavTabs';
import RiskAssessmentTab from '@/components/ehs/RiskAssessmentTab';
import SafetyInspectionTab from '@/components/ehs/SafetyInspectionTab';
import IncidentTab from '@/components/ehs/IncidentTab';
import EhsReviewTab from '@/components/ehs/EhsReviewTab';
import EducationLinkTab from '@/components/ehs/EducationLinkTab';
import EhsModals from '@/components/ehs/EhsModals';
import type {
  RiskAssessmentItem,
  SafetyInspectionItem,
  IncidentEhsItem,
  EhsReviewItem,
  EhsSummary,
} from '@/lib/ehs/types';

export default function EhsPage() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [activeTab, setActiveTab] = useState<EhsTabKey>('risks');

  const [summary, setSummary] = useState<EhsSummary | null>(null);
  const [risks, setRisks] = useState<RiskAssessmentItem[]>([]);
  const [inspections, setInspections] = useState<SafetyInspectionItem[]>([]);
  const [incidents, setIncidents] = useState<IncidentEhsItem[]>([]);
  const [reviews, setReviews] = useState<EhsReviewItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [riskModalOpen, setRiskModalOpen] = useState(false);
  const [selectedRisk, setSelectedRisk] = useState<RiskAssessmentItem | null>(null);
  const [inspectionModalOpen, setInspectionModalOpen] = useState(false);
  const [selectedInspection, setSelectedInspection] = useState<SafetyInspectionItem | null>(null);
  const [incidentModalOpen, setIncidentModalOpen] = useState(false);
  const [selectedIncident, setSelectedIncident] = useState<IncidentEhsItem | null>(null);
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [selectedReview, setSelectedReview] = useState<EhsReviewItem | null>(null);
  // Executive check
  const isExecutive = appUser?.role === 'master' || appUser?.role === 'admin' ||
    String(appUser?.rank || '').includes('\uB300\uD45C') || String(appUser?.rank || '').includes('\uC774\uC0AC');

  const fetchAll = useCallback(async () => {
    try {
      setLoading(true);
      const [sumRes, rRes, iRes, incRes, revRes] = await Promise.all([
        fetch('/api/ehs/summary').then((r) => r.json()),
        fetch('/api/ehs/risks').then((r) => r.json()),
        fetch('/api/ehs/inspections').then((r) => r.json()),
        fetch('/api/ehs/incidents').then((r) => r.json()),
        fetch('/api/ehs/reviews').then((r) => r.json()),
      ]);
      if (sumRes.success) setSummary(sumRes.summary);
      if (rRes.success) setRisks(rRes.items || []);
      if (iRes.success) setInspections(iRes.items || []);
      if (incRes.success) setIncidents(incRes.items || []);
      if (revRes.success) setReviews(revRes.items || []);
    } catch (err) {
      console.error('[EHS_PAGE] fetch error:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const handleSaveRisk = async (data: any) => {
    const url = selectedRisk ? `/api/ehs/risks/${selectedRisk.id}` : '/api/ehs/risks';
    await fetch(url, { method: selectedRisk ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    await fetchAll();
  };

  const handleSaveInspection = async (data: any) => {
    const url = selectedInspection ? `/api/ehs/inspections/${selectedInspection.id}` : '/api/ehs/inspections';
    await fetch(url, { method: selectedInspection ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    await fetchAll();
  };

  const handleSaveIncident = async (data: any) => {
    const url = selectedIncident ? `/api/ehs/incidents/${selectedIncident.id}` : '/api/ehs/incidents';
    await fetch(url, { method: selectedIncident ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    await fetchAll();
  };

  const handleSaveReview = async (data: any) => {
    await fetch('/api/ehs/reviews', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    await fetchAll();
  };

  const handleSignReview = async (reviewId: string, data: any) => {
    await fetch(`/api/ehs/reviews/${reviewId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    await fetchAll();
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{t('환경·산업안전 (중대재해처벌법 기록)')}</h1>
        <p className="text-sm text-muted-foreground">{t('위험성 평가, 안전점검, 사고 보고 및 경영책임자 반기 이행 점검 불변 기록 보관')}</p>
      </div>

      <EhsSummaryBanner summary={summary} loading={loading} />

      <EhsNavTabs activeTab={activeTab} onTabChange={setActiveTab} />

      {activeTab === 'risks' && (
        <RiskAssessmentTab
          items={risks}
          onOpenCreate={() => { setSelectedRisk(null); setRiskModalOpen(true); }}
          onEdit={(it) => { setSelectedRisk(it); setRiskModalOpen(true); }}
          loading={loading}
        />
      )}
      {activeTab === 'inspections' && (
        <SafetyInspectionTab
          items={inspections}
          onOpenCreate={() => { setSelectedInspection(null); setInspectionModalOpen(true); }}
          onEdit={(it) => { setSelectedInspection(it); setInspectionModalOpen(true); }}
          loading={loading}
        />
      )}
      {activeTab === 'incidents' && (
        <IncidentTab
          items={incidents}
          onOpenCreate={() => { setSelectedIncident(null); setIncidentModalOpen(true); }}
          onEdit={(it) => { setSelectedIncident(it); setIncidentModalOpen(true); }}
          loading={loading}
        />
      )}
      {activeTab === 'reviews' && (
        <EhsReviewTab
          items={reviews}
          onOpenCreate={() => { setSelectedReview(null); setReviewModalOpen(true); }}
          onSelectReview={(it) => { setSelectedReview(it); setReviewModalOpen(true); }}
          loading={loading}
        />
      )}
      {activeTab === 'education' && <EducationLinkTab />}

      <EhsModals
        riskModalOpen={riskModalOpen}
        onCloseRisk={() => setRiskModalOpen(false)}
        onSaveRisk={handleSaveRisk}
        selectedRisk={selectedRisk}
        inspectionModalOpen={inspectionModalOpen}
        onCloseInspection={() => setInspectionModalOpen(false)}
        onSaveInspection={handleSaveInspection}
        selectedInspection={selectedInspection}
        incidentModalOpen={incidentModalOpen}
        onCloseIncident={() => setIncidentModalOpen(false)}
        onSaveIncident={handleSaveIncident}
        selectedIncident={selectedIncident}
        reviewModalOpen={reviewModalOpen}
        onCloseReview={() => setReviewModalOpen(false)}
        onSaveReview={handleSaveReview}
        onSignReview={handleSignReview}
        selectedReview={selectedReview}
        isExecutive={isExecutive}
      />
    </div>
  );
}
