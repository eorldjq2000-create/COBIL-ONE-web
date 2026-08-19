"use client";

import React, { useState, useEffect } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Users, Target, UserCheck, Plus, TrendingUp, CheckCircle, Clock } from 'lucide-react';
import { toast } from 'sonner';

export default function SalesCrmFrame() {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState<'opportunities' | 'leads' | 'customers'>('opportunities');

  const [opportunities, setOpportunities] = useState<any[]>([]);
  const [leads, setLeads] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  // 모달 상태
  const [showOppModal, setShowOppModal] = useState(false);
  const [showLeadModal, setShowLeadModal] = useState(false);

  // 폼 상태
  const [leadForm, setLeadForm] = useState({
    company_name: '',
    contact_name: '',
    contact_phone: '',
    contact_email: '',
    interest_item: '',
    estimated_budget: 0,
  });

  const [oppForm, setOppForm] = useState({
    opportunity_name: '',
    customer_name: '',
    expected_amount: 0,
    expected_close_date: '',
    win_probability: 20,
  });

  const fetchCrmData = async () => {
    setLoading(true);
    try {
      const [oppRes, leadRes, custRes] = await Promise.all([
        fetch('/api/sales/crm/opportunities'),
        fetch('/api/sales/crm/leads'),
        fetch('/api/sales/crm/customers'),
      ]);

      if (oppRes.ok) {
        const data = await oppRes.json();
        setOpportunities(data.opportunities || []);
      }
      if (leadRes.ok) {
        const data = await leadRes.json();
        setLeads(data.leads || []);
      }
      if (custRes.ok) {
        const data = await custRes.json();
        setCustomers(data.customers || []);
      }
    } catch (err) {
      console.error('CRM fetch failed', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCrmData();
  }, []);

  const handleCreateLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leadForm.company_name || !leadForm.contact_name) {
      toast.error(t('필수 정보를 입력하세요.'));
      return;
    }
    try {
      const res = await fetch('/api/sales/crm/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(leadForm),
      });
      if (!res.ok) throw new Error('리드 등록 실패');
      toast.success(t('신규 리드가 성공적으로 등록되었습니다.'));
      setShowLeadModal(false);
      setLeadForm({ company_name: '', contact_name: '', contact_phone: '', contact_email: '', interest_item: '', estimated_budget: 0 });
      fetchCrmData();
    } catch (err: any) {
      toast.error(err.message || t('등록 실패'));
    }
  };

  const handleCreateOpp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oppForm.opportunity_name || !oppForm.customer_name) {
      toast.error(t('필수 정보를 입력하세요.'));
      return;
    }
    try {
      const res = await fetch('/api/sales/crm/opportunities', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(oppForm),
      });
      if (!res.ok) throw new Error('영업 기회 등록 실패');
      toast.success(t('신규 영업 기회가 등록되었습니다.'));
      setShowOppModal(false);
      setOppForm({ opportunity_name: '', customer_name: '', expected_amount: 0, expected_close_date: '', win_probability: 20 });
      fetchCrmData();
    } catch (err: any) {
      toast.error(err.message || t('등록 실패'));
    }
  };

  const handleAdvanceStage = async (oppId: string, currentStage: string) => {
    const nextMap: Record<string, string> = {
      LEAD: 'QUALIFIED',
      QUALIFIED: 'PROPOSAL',
      PROPOSAL: 'NEGOTIATION',
      NEGOTIATION: 'WON',
    };
    const nextStage = nextMap[currentStage];
    if (!nextStage) return;

    try {
      const res = await fetch('/api/sales/crm/opportunities', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ opportunityId: oppId, nextStage }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || '단계 변경 실패');
      }
      toast.success(t(`단계가 ${nextStage}(으)로 상향되었습니다.`));
      fetchCrmData();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  return (
    <div className="w-full h-full p-6 flex flex-col space-y-4 overflow-y-auto bg-neutral-50 dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100">
      {/* 상단 헤더 & 탭 네비게이션 */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-4">
        <div>
          <h2 className="text-2xl font-bold flex items-center gap-2">
            <Target className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
            {t('스마트 CRM & 영업 파이프라인')}
          </h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            {t('리드 발굴, 고객사 이력 관리 및 영업 기회 단계별 성약 파이프라인')}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex bg-neutral-200 dark:bg-neutral-800 p-1 rounded-lg">
            <button
              onClick={() => setActiveTab('opportunities')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                activeTab === 'opportunities'
                  ? 'bg-white dark:bg-neutral-700 text-indigo-600 dark:text-indigo-300 shadow'
                  : 'text-neutral-600 dark:text-neutral-400'
              }`}
            >
              {t('영업 기회')} ({opportunities.length})
            </button>
            <button
              onClick={() => setActiveTab('leads')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                activeTab === 'leads'
                  ? 'bg-white dark:bg-neutral-700 text-indigo-600 dark:text-indigo-300 shadow'
                  : 'text-neutral-600 dark:text-neutral-400'
              }`}
            >
              {t('리드 풀')} ({leads.length})
            </button>
            <button
              onClick={() => setActiveTab('customers')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                activeTab === 'customers'
                  ? 'bg-white dark:bg-neutral-700 text-indigo-600 dark:text-indigo-300 shadow'
                  : 'text-neutral-600 dark:text-neutral-400'
              }`}
            >
              {t('고객사 관리')} ({customers.length})
            </button>
          </div>

          {activeTab === 'opportunities' && (
            <button
              onClick={() => setShowOppModal(true)}
              className="flex items-center gap-1 bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition"
            >
              <Plus className="w-4 h-4" />
              {t('+ 영업 기회 등록')}
            </button>
          )}

          {activeTab === 'leads' && (
            <button
              onClick={() => setShowLeadModal(true)}
              className="flex items-center gap-1 bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition"
            >
              <Plus className="w-4 h-4" />
              {t('+ 신규 리드 발굴')}
            </button>
          )}
        </div>
      </div>

      {/* 1. 영업 기회 파이프라인 (Opportunities View) */}
      {activeTab === 'opportunities' && (
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3 flex-1 overflow-x-auto min-h-[500px]">
          {['LEAD', 'QUALIFIED', 'PROPOSAL', 'NEGOTIATION', 'WON'].map(stage => {
            const stageOpps = opportunities.filter(o => o.stage === stage);
            const stageLabels: Record<string, string> = {
              LEAD: t('1. 리드 접수'),
              QUALIFIED: t('2. 자격 검증'),
              PROPOSAL: t('3. 제안/견적'),
              NEGOTIATION: t('4. 계약 협상'),
              WON: t('5. 수주 완료'),
            };

            return (
              <div
                key={stage}
                className="bg-neutral-100 dark:bg-neutral-800/60 rounded-xl p-3 flex flex-col space-y-3 min-w-[200px]"
              >
                <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-700 pb-2">
                  <span className="text-xs font-bold">{stageLabels[stage]}</span>
                  <span className="text-[10px] bg-neutral-200 dark:bg-neutral-700 px-1.5 py-0.5 rounded-full font-mono">
                    {stageOpps.length}
                  </span>
                </div>

                <div className="space-y-2 flex-1 overflow-y-auto max-h-[600px]">
                  {stageOpps.length === 0 ? (
                    <div className="text-center py-8 text-[11px] text-neutral-400 dark:text-neutral-500">
                      {t('항목 없음')}
                    </div>
                  ) : (
                    stageOpps.map(opp => (
                      <div
                        key={opp.id}
                        className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg p-3 space-y-2 shadow-sm hover:shadow transition"
                      >
                        <div className="text-xs font-bold text-neutral-800 dark:text-neutral-200">
                          {opp.opportunity_name}
                        </div>
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                          {opp.customer_name}
                        </div>
                        <div className="flex items-center justify-between text-xs font-mono pt-1 border-t border-neutral-100 dark:border-neutral-800">
                          <span className="text-indigo-600 dark:text-indigo-400 font-bold">
                            ₩{(opp.expected_amount || 0).toLocaleString()}
                          </span>
                          <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">
                            {opp.win_probability}%
                          </span>
                        </div>

                        {stage !== 'WON' && stage !== 'LOST' && (
                          <button
                            onClick={() => handleAdvanceStage(opp.id, opp.stage)}
                            className="w-full mt-2 text-[10px] bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 text-indigo-700 dark:text-indigo-300 py-1 rounded font-semibold transition"
                          >
                            {t('다음 단계 전이 ➔')}
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 2. 리드 풀 (Leads View) */}
      {activeTab === 'leads' && (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden shadow-sm">
          <table className="w-full text-left text-xs">
            <thead className="bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300">
              <tr>
                <th className="p-3">리드 번호</th>
                <th className="p-3">기업명</th>
                <th className="p-3">담당자</th>
                <th className="p-3">연락처</th>
                <th className="p-3">관심 품목</th>
                <th className="p-3">예상 예산</th>
                <th className="p-3">상태</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {leads.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-neutral-400">
                    등록된 리드가 없습니다.
                  </td>
                </tr>
              ) : (
                leads.map(lead => (
                  <tr key={lead.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40 transition">
                    <td className="p-3 font-mono font-bold text-indigo-600 dark:text-indigo-400">{lead.lead_number}</td>
                    <td className="p-3 font-semibold">{lead.company_name}</td>
                    <td className="p-3">{lead.contact_name}</td>
                    <td className="p-3 font-mono">{lead.contact_phone || lead.contact_email || '-'}</td>
                    <td className="p-3">{lead.interest_item || '-'}</td>
                    <td className="p-3 font-mono font-semibold">₩{(lead.estimated_budget || 0).toLocaleString()}</td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 text-[10px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 rounded">
                        {lead.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* 3. 고객사 관리 (Customers View) */}
      {activeTab === 'customers' && (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden shadow-sm">
          <table className="w-full text-left text-xs">
            <thead className="bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300">
              <tr>
                <th className="p-3">고객 코드</th>
                <th className="p-3">고객사명</th>
                <th className="p-3">사업자등록번호</th>
                <th className="p-3">담당자</th>
                <th className="p-3">등급</th>
                <th className="p-3">PII 법정보존기한</th>
                <th className="p-3">상태</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {customers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-neutral-400">
                    등록된 고객사가 없습니다.
                  </td>
                </tr>
              ) : (
                customers.map(cust => (
                  <tr key={cust.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40 transition">
                    <td className="p-3 font-mono font-bold text-indigo-600 dark:text-indigo-400">{cust.customer_code}</td>
                    <td className="p-3 font-semibold">{cust.customer_name}</td>
                    <td className="p-3 font-mono">{cust.business_number || '-'}</td>
                    <td className="p-3">{cust.contact_person || '-'}</td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 text-[10px] font-semibold bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300 rounded">
                        {cust.customer_grade}
                      </span>
                    </td>
                    <td className="p-3 text-[11px] text-neutral-500 font-mono">
                      {cust.retention_until ? String(cust.retention_until).slice(0, 10) : '5년 법정보관'}
                    </td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 text-[10px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 rounded">
                        {cust.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* 리드 등록 모달 */}
      {showLeadModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-neutral-900 rounded-xl p-6 max-w-md w-full space-y-4 shadow-xl">
            <h3 className="text-lg font-bold">{t('신규 리드 등록')}</h3>
            <form onSubmit={handleCreateLead} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">{t('회사명')} *</label>
                <input
                  required
                  value={leadForm.company_name}
                  onChange={e => setLeadForm({ ...leadForm, company_name: e.target.value })}
                  className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">{t('담당자명')} *</label>
                <input
                  required
                  value={leadForm.contact_name}
                  onChange={e => setLeadForm({ ...leadForm, contact_name: e.target.value })}
                  className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">{t('연락처')}</label>
                <input
                  value={leadForm.contact_phone}
                  onChange={e => setLeadForm({ ...leadForm, contact_phone: e.target.value })}
                  className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">{t('관심 품목')}</label>
                <input
                  value={leadForm.interest_item}
                  onChange={e => setLeadForm({ ...leadForm, interest_item: e.target.value })}
                  className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">{t('예상 예산 (원)')}</label>
                <input
                  type="number"
                  value={leadForm.estimated_budget}
                  onChange={e => setLeadForm({ ...leadForm, estimated_budget: Number(e.target.value) })}
                  className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowLeadModal(false)}
                  className="px-4 py-2 border rounded dark:border-neutral-700"
                >
                  {t('취소')}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-indigo-600 text-white font-bold rounded"
                >
                  {t('등록하기')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 영업 기회 등록 모달 */}
      {showOppModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-neutral-900 rounded-xl p-6 max-w-md w-full space-y-4 shadow-xl">
            <h3 className="text-lg font-bold">{t('신규 영업 기회 등록')}</h3>
            <form onSubmit={handleCreateOpp} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">{t('영업 기회명')} *</label>
                <input
                  required
                  placeholder="예: 2026 하반기 설비 납품 프로젝트"
                  value={oppForm.opportunity_name}
                  onChange={e => setOppForm({ ...oppForm, opportunity_name: e.target.value })}
                  className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">{t('고객사명')} *</label>
                <input
                  required
                  value={oppForm.customer_name}
                  onChange={e => setOppForm({ ...oppForm, customer_name: e.target.value })}
                  className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">{t('예상 수주 금액 (원)')}</label>
                <input
                  type="number"
                  value={oppForm.expected_amount}
                  onChange={e => setOppForm({ ...oppForm, expected_amount: Number(e.target.value) })}
                  className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowOppModal(false)}
                  className="px-4 py-2 border rounded dark:border-neutral-700"
                >
                  {t('취소')}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-indigo-600 text-white font-bold rounded"
                >
                  {t('등록하기')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
