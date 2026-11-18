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
import { calculateEhsSummary } from '@/lib/ehs/summary';
import type {
  RiskAssessmentItem,
  SafetyInspectionItem,
  IncidentEhsItem,
  EhsReviewItem,
  EhsSummary,
} from '@/lib/ehs/types';
import { v2AuthFetch } from '@/lib/v2/authFetch';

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

  const isExecutive = appUser?.role === 'master' || appUser?.role === 'admin' ||
    String(appUser?.rank || '').includes('\uB300\uD45C') || String(appUser?.rank || '').includes('\uC774\uC0AC');

  const fetchAll = useCallback(async () => {
    try {
      setLoading(true);
      const companyId = appUser?.company_code || appUser?.company_id || '';
      const headers: Record<string, string> = companyId ? { 'x-company-id': companyId } : {};

      const [rRes, iRes, incRes, revRes] = await Promise.all([
        v2AuthFetch('/api/v2/r/ehs-risks?limit=200', { headers }).then((r) => r.json()).catch(() => ({ rows: [] })),
        v2AuthFetch('/api/v2/r/ehs-inspections?limit=200', { headers }).then((r) => r.json()).catch(() => ({ rows: [] })),
        v2AuthFetch('/api/v2/r/ehs-incidents?limit=200', { headers }).then((r) => r.json()).catch(() => ({ rows: [] })),
        v2AuthFetch('/api/v2/r/ehs-reviews?limit=200', { headers }).then((r) => r.json()).catch(() => ({ rows: [] })),
      ]);

      const toArr = (res: any) => (Array.isArray(res?.rows) ? res.rows : Array.isArray(res?.items) ? res.items : []);
      const mappedRisks: RiskAssessmentItem[] = toArr(rRes).map((r: any) => ({
        id: r.id || r.risk_no || crypto.randomUUID(), company_code: r.company_id || r.company_code || companyId,
        branch_uid: r.tax_unit_id || r.branch_uid || '', workplace: r.workplace || r.risk_no || '공정',
        risk_factor: r.hazard || r.risk_factor || '', severity: Number(r.impact ?? r.severity ?? 1),
        probability: Number(r.likelihood ?? r.probability ?? 1),
        risk_level: Number(r.risk_level ?? ((r.likelihood || 1) * (r.impact || 1))),
        countermeasure: r.countermeasure || '',
        countermeasure_status: r.countermeasure_status || (r.status === 'CLOSED' ? 'COMPLETED' : 'PENDING'),
        action_due_date: r.action_due_date || r.created_at || '', reassessment_date: r.reassessment_date || '',
        status: r.status || 'IDENTIFIED', assessor_id: r.assessor_id || '', assessor_name: r.assessor_name || '', ...r,
      }));

      const mappedInspections: SafetyInspectionItem[] = toArr(iRes).map((i: any) => ({
        id: i.id || i.inspection_no || crypto.randomUUID(), company_code: i.company_id || i.company_code || companyId,
        branch_uid: i.tax_unit_id || i.branch_uid || '', title: i.title || i.inspection_no || '안전점검',
        inspection_date: i.inspected_on || i.inspection_date || i.created_at || '', inspection_type: i.inspection_type || 'REGULAR',
        target_area: i.target_area || (i.equipment_id ? `설비 ${i.equipment_id}` : '전 구역'),
        inspector_id: i.inspector_id || '', inspector_name: i.inspector_name || '점검자',
        checklist: Array.isArray(i.checklist) ? i.checklist : [],
        result: typeof i.result === 'string' ? i.result : (i.result?.status || 'PASS'), status: i.status || 'OPEN', ...i,
      }));

      const mappedIncidents: IncidentEhsItem[] = toArr(incRes).map((inc: any) => ({
        id: inc.id || inc.incident_no || crypto.randomUUID(), company_code: inc.company_id || inc.company_code || companyId,
        branch_uid: inc.tax_unit_id || inc.branch_uid || '', title: inc.title || inc.incident_no || inc.description || '안전사고',
        incident_date: inc.occurred_at || inc.incident_date || inc.created_at || '',
        incident_type: inc.incident_type || (inc.severity === 'FATAL' || inc.severity === 'SERIOUS' ? 'SERIOUS' : 'NEAR_MISS'),
        location: inc.location || (inc.equipment_id ? `설비 ${inc.equipment_id}` : '현장'),
        description: inc.description || '', immediate_action: inc.immediate_action || '',
        reporter_id: inc.reporter_id || '', reporter_name: inc.reporter_name || '보고자', status: inc.status || 'REPORTED', ...inc,
      }));

      const mappedReviews: EhsReviewItem[] = toArr(revRes).map((rev: any) => ({
        id: rev.id || crypto.randomUUID(), company_code: rev.company_id || rev.company_code || companyId,
        branch_uid: rev.tax_unit_id || rev.branch_uid || '', target_period: rev.target_period || rev.source_type || '2026 하반기',
        review_date: rev.reviewed_at || rev.review_date || rev.created_at || '', reviewer_id: rev.reviewer_id || '',
        reviewer_name: rev.reviewer_name || '대표이사', reviewer_rank: rev.reviewer_rank || '대표이사',
        summary: rev.summary || rev.conclusion || '안전보건 관리체계 이행 상태 점검',
        checklist: Array.isArray(rev.checklist) ? rev.checklist : [],
        budget_executed_amount: Number(rev.budget_executed_amount || 0), status: rev.status || 'DRAFT', ...rev,
      }));

      setRisks(mappedRisks);
      setInspections(mappedInspections);
      setIncidents(mappedIncidents);
      setReviews(mappedReviews);
      setSummary(calculateEhsSummary({ risks: mappedRisks, inspections: mappedInspections, incidents: mappedIncidents, reviews: mappedReviews }));
    } catch (err) {
      console.error('[EHS_PAGE] fetch error:', err);
    } finally {
      setLoading(false);
    }
  }, [appUser?.company_code, appUser?.company_id]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  const writeHeaders = () => ({
    'Content-Type': 'application/json',
    'Idempotency-Key': crypto.randomUUID(),
    ...((appUser?.company_code || appUser?.company_id) ? { 'x-company-id': appUser?.company_code || appUser?.company_id || '' } : {}),
  });

  const handleSaveRisk = async (data: any) => {
    const url = selectedRisk ? `/api/v2/r/ehs-risks/${selectedRisk.id}` : '/api/v2/r/ehs-risks';
    await v2AuthFetch(url, { method: selectedRisk ? 'PATCH' : 'POST', headers: writeHeaders(), body: JSON.stringify(data) });
    await fetchAll();
  };

  const handleSaveInspection = async (data: any) => {
    const url = selectedInspection ? `/api/v2/r/ehs-inspections/${selectedInspection.id}` : '/api/v2/r/ehs-inspections';
    await v2AuthFetch(url, { method: selectedInspection ? 'PATCH' : 'POST', headers: writeHeaders(), body: JSON.stringify(data) });
    await fetchAll();
  };

  const handleSaveIncident = async (data: any) => {
    const url = selectedIncident ? `/api/v2/r/ehs-incidents/${selectedIncident.id}` : '/api/v2/r/ehs-incidents';
    await v2AuthFetch(url, { method: selectedIncident ? 'PATCH' : 'POST', headers: writeHeaders(), body: JSON.stringify(data) });
    await fetchAll();
  };

  const handleSaveReview = async (data: any) => {
    await v2AuthFetch('/api/v2/r/ehs-reviews', { method: 'POST', headers: writeHeaders(), body: JSON.stringify(data) });
    await fetchAll();
  };

  const handleSignReview = async (reviewId: string, data: any) => {
    await v2AuthFetch(`/api/v2/r/ehs-reviews/${reviewId}`, { method: 'PATCH', headers: writeHeaders(), body: JSON.stringify(data) });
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
        <RiskAssessmentTab items={risks} onOpenCreate={() => { setSelectedRisk(null); setRiskModalOpen(true); }} onEdit={(it) => { setSelectedRisk(it); setRiskModalOpen(true); }} loading={loading} />
      )}
      {activeTab === 'inspections' && (
        <SafetyInspectionTab items={inspections} onOpenCreate={() => { setSelectedInspection(null); setInspectionModalOpen(true); }} onEdit={(it) => { setSelectedInspection(it); setInspectionModalOpen(true); }} loading={loading} />
      )}
      {activeTab === 'incidents' && (
        <IncidentTab items={incidents} onOpenCreate={() => { setSelectedIncident(null); setIncidentModalOpen(true); }} onEdit={(it) => { setSelectedIncident(it); setIncidentModalOpen(true); }} loading={loading} />
      )}
      {activeTab === 'reviews' && (
        <EhsReviewTab items={reviews} onOpenCreate={() => { setSelectedReview(null); setReviewModalOpen(true); }} onSelectReview={(it) => { setSelectedReview(it); setReviewModalOpen(true); }} loading={loading} />
      )}
      {activeTab === 'education' && <EducationLinkTab />}

      <EhsModals
        riskModalOpen={riskModalOpen} onCloseRisk={() => setRiskModalOpen(false)} onSaveRisk={handleSaveRisk} selectedRisk={selectedRisk}
        inspectionModalOpen={inspectionModalOpen} onCloseInspection={() => setInspectionModalOpen(false)} onSaveInspection={handleSaveInspection} selectedInspection={selectedInspection}
        incidentModalOpen={incidentModalOpen} onCloseIncident={() => setIncidentModalOpen(false)} onSaveIncident={handleSaveIncident} selectedIncident={selectedIncident}
        reviewModalOpen={reviewModalOpen} onCloseReview={() => setReviewModalOpen(false)} onSaveReview={handleSaveReview} onSignReview={handleSignReview} selectedReview={selectedReview}
        isExecutive={isExecutive}
      />
    </div>
  );
}
