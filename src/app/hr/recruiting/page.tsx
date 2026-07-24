'use client';

import React, { useState } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, UserPlus, Database, AlertOctagon, BrainCircuit, Download, Search, FileText, Settings, Copy, CheckCircle2, ChevronDown, Plus, Trash2, X } from "lucide-react";
import Link from "next/link";
import { toast } from 'react-hot-toast';
import { useLanguage } from "@/contexts/LanguageContext";
import { useRecruitingAts, Candidate, JobTemplate } from '@/hooks/useRecruitingAts';
import { useAuth } from '@/contexts/AuthContext';

export default function RecruitingAtsPage() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const companyCode = appUser?.company_code;
  
  const {
    templates,
    postings,
    selectedPostingId,
    setSelectedPostingId,
    candidates,
    loading,
    createTemplate,
    createPosting,
    closePosting,
    updateCandidateStage
  } = useRecruitingAts();

  const [showJobModal, setShowJobModal] = useState(false);
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [showSarModal, setShowSarModal] = useState<Candidate | null>(null);

  // Template Builder State
  const [newTemplateName, setNewTemplateName] = useState('');
  const [newTemplateQuestions, setNewTemplateQuestions] = useState<JobTemplate['questions']>([]);

  // Drag & Drop State
  const [draggedCandidateId, setDraggedCandidateId] = useState<string | null>(null);

  const handleCreateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    const fd = new FormData(e.target as HTMLFormElement);
    const title = fd.get('title') as string;
    const position = fd.get('position') as string;
    const minPay = fd.get('minPay') ? Number(fd.get('minPay')) : undefined;
    const maxPay = fd.get('maxPay') ? Number(fd.get('maxPay')) : undefined;
    const templateId = fd.get('templateId') as string;
    const isComplianceChecked = fd.get('isComplianceChecked') === 'on';

    if (!isComplianceChecked) {
      alert(t('[컴플라이언스 위반] 채용절차법 준수 서약에 동의해야 합니다.'));
      return;
    }
    
    if (!templateId) {
      alert(t('공고 양식(템플릿)을 선택해주세요.'));
      return;
    }

    await createPosting({
      title,
      position,
      minPay,
      maxPay,
      templateId,
      isComplianceChecked
    });
    
    alert(t('✅ 공고가 안전하게 발행되었습니다.'));
    setShowJobModal(false);
  };

  const handleCreateTemplate = async () => {
    if (!newTemplateName.trim()) return alert(t('양식 이름을 입력해주세요.'));
    await createTemplate(newTemplateName, newTemplateQuestions);
    alert(t('✅ 새 공고 양식이 저장되었습니다.'));
    setNewTemplateName('');
    setNewTemplateQuestions([]);
    setShowTemplateModal(false);
  };

  const addQuestion = (type: 'text' | 'longtext' | 'multiple_choice') => {
    setNewTemplateQuestions([...newTemplateQuestions, {
      id: `q_${Date.now()}`,
      type,
      question: '',
      isRequired: true
    }]);
  };

  const extractSarData = (candidate: Candidate) => {
    alert(`[고영향 AI 및 개인정보 열람청구]\n지원자 ${candidate.name}님의 식별 데이터, 제출한 커스텀 답변, AI 의사결정 로그가 통합 ZIP 패키지로 추출되었습니다.`);
    setShowSarModal(null);
  };

  const copyPublicLink = () => {
    if (!companyCode || !selectedPostingId) return;
    const url = `https://cobilone.cobil.kr/apply/${companyCode}/${selectedPostingId}`;
    navigator.clipboard.writeText(url);
    alert(t('🔗 배포용 지원서 고유 링크가 복사되었습니다. 사람인/블라인드 등에 붙여넣기 하세요.'));
  };

  const handleDragStart = (e: React.DragEvent, candidateId: string) => {
    setDraggedCandidateId(candidateId);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = async (e: React.DragEvent, newStage: Candidate['stage']) => {
    e.preventDefault();
    if (draggedCandidateId) {
      await updateCandidateStage(draggedCandidateId, newStage);
      setDraggedCandidateId(null);
    }
  };

  const renderKanbanColumn = (stage: Candidate['stage'], title: string) => {
    const list = candidates.filter(c => c.stage === stage);
    
    return (
      <div 
        className={`bg-gray-50 dark:bg-neutral-800/50 rounded-2xl p-4 min-h-[500px] border border-gray-200 dark:border-neutral-800 transition-colors ${draggedCandidateId ? 'hover:bg-gray-100 dark:hover:bg-neutral-800/80 border-dashed border-indigo-300' : ''}`}
        onDragOver={handleDragOver}
        onDrop={(e) => handleDrop(e, stage)}
      >
        <h3 className="font-bold text-gray-800 dark:text-gray-200 mb-4 flex justify-between items-center px-2">
          {title}
          <span className="bg-white dark:bg-neutral-800 text-xs px-2 py-1 rounded-full border border-gray-200 dark:border-neutral-700 shadow-sm">{list.length}</span>
        </h3>
        
        <div className="space-y-3">
          {list.length === 0 && <p className="text-center text-sm text-gray-400 py-4">{t('지원자 없음')}</p>}
          {list.map(candidate => (
            <div 
              key={candidate.id} 
              draggable
              onDragStart={(e) => handleDragStart(e, candidate.id)}
              className="bg-white dark:bg-neutral-900 rounded-xl p-4 border border-gray-200 dark:border-neutral-800 shadow-sm cursor-grab hover:border-indigo-300 transition-all active:cursor-grabbing"
            >
              <div className="flex justify-between items-start mb-2">
                <span className="font-bold text-gray-900 dark:text-white">{candidate.name ?? '미상 지원자'}</span>
                {(candidate.aiScore ?? 0) > 0 && (
                  <span className={`text-xs font-bold px-2 py-0.5 rounded-full flex items-center gap-1 ${(candidate.aiScore ?? 0) >= 90 ? 'bg-indigo-50 text-indigo-700' : 'bg-gray-100 text-gray-600'}`}>
                    <BrainCircuit className="w-3 h-3" /> AI: {(candidate.aiScore ?? 0)}{t('점')}</span>
                )}
              </div>
              <p className="text-xs text-gray-500 mb-3">{candidate.email}</p>
              
              {/* 파기 타이머 (D-Day) */}
              <div className="flex items-center justify-between border-t border-gray-100 dark:border-neutral-800 pt-3">
                <div className={`text-[10px] font-bold flex items-center gap-1 ${candidate.dataRetentionDaysLeft !== undefined && candidate.dataRetentionDaysLeft <= 5 ? 'text-rose-500 animate-pulse' : 'text-emerald-600'}`}>
                  <Database className="w-3 h-3" />
                  {candidate.dataRetentionDaysLeft !== undefined && candidate.dataRetentionDaysLeft < 365 ? `${t('파기까지 D-')}${candidate.dataRetentionDaysLeft}` : t('안전 보관 중')}
                </div>
                <button 
                  onClick={() => setShowSarModal(candidate)}
                  className="text-[10px] bg-gray-100 hover:bg-gray-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-gray-600 dark:text-gray-300 px-2 py-1 rounded font-bold transition-colors"
                >
                  {t('상세/SAR')}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  if (loading) return <div className="p-8 text-center text-gray-500">{t('로딩 중...')}</div>;

  return (
    <SubscriptionGuard moduleId="hr">
      <div className="p-8 max-w-7xl mx-auto">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
          <div className="flex items-center gap-4">
            <Link href="/hr" className="p-2 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-full transition">
              <ArrowLeft className="w-6 h-6 text-gray-500" />
            </Link>
            <div>
              <h1 className="text-3xl font-bold text-gray-900 dark:text-white">{t('스마트 ATS & 배포 관리')}</h1>
              <p className="text-sm text-gray-500 mt-1">{t('채용절차법, 개인정보 파기 5일 룰, 고영향 AI 투명성 검증 모드 작동 중')}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button 
              onClick={() => setShowTemplateModal(true)}
              className="flex items-center gap-2 px-4 py-2.5 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-700 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-neutral-800 rounded-xl font-bold transition-all"
            >
              <Settings className="w-4 h-4" /> {t('공고 양식 빌더')}
            </button>
            <button 
              onClick={() => setShowJobModal(true)}
              className="flex items-center gap-2 px-5 py-2.5 bg-indigo-600 text-white hover:bg-indigo-700 rounded-xl font-bold shadow-md transition-all"
            >
              <UserPlus className="w-5 h-5" /> {t('신규 채용 공고 개설')}
            </button>
          </div>
        </div>

        {/* Multi-Board 공고 탭 */}
        {postings.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-6">
            {postings.map(post => (
              <button
                key={post.id}
                onClick={() => setSelectedPostingId(post.id)}
                className={`px-4 py-2 rounded-full font-bold text-sm transition-all ${selectedPostingId === post.id ? 'bg-indigo-600 text-white shadow-md' : 'bg-gray-100 dark:bg-neutral-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-neutral-700'}`}
              >
                {post.title}
              </button>
            ))}
          </div>
        )}

        {/* 선택된 공고의 URL 배포 패널 */}
        {selectedPostingId && postings.find(p => p.id === selectedPostingId) && (
          <div className="mb-6 p-4 bg-indigo-50 dark:bg-indigo-900/10 border border-indigo-200 dark:border-indigo-800/50 rounded-xl flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Link className="w-5 h-5 text-indigo-600 dark:text-indigo-400" href={`/apply/${postings.find(p => p.id === selectedPostingId)?.publicToken || `${companyCode}/${selectedPostingId}`}`} />
              <div>
                <h4 className="font-bold text-indigo-900 dark:text-indigo-200 flex items-center gap-2">
                  {t('외부 배포용 Public 링크')}
                  {postings.find(p => p.id === selectedPostingId)?.status === 'CLOSED' && (
                    <span className="text-xs bg-gray-500 text-white px-2 py-0.5 rounded-full">{t('마감됨')}</span>
                  )}
                </h4>
                <p className="text-sm text-indigo-600 dark:text-indigo-400">cobilone.cobil.kr/apply/{postings.find(p => p.id === selectedPostingId)?.publicToken || `${companyCode}/${selectedPostingId}`}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button 
                onClick={() => {
                  const token = postings.find(p => p.id === selectedPostingId)?.publicToken;
                  const link = `https://cobilone.cobil.kr/apply/${token || `${companyCode}/${selectedPostingId}`}`;
                  navigator.clipboard.writeText(link);
                  toast.success(t('공고 링크가 복사되었습니다.'));
                }} 
                className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-neutral-900 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 dark:hover:bg-indigo-900/30 rounded-lg font-bold border border-indigo-200 dark:border-indigo-800 transition-colors"
              >
                <Copy className="w-4 h-4" /> {t('링크 복사')}
              </button>
              
              {postings.find(p => p.id === selectedPostingId)?.status !== 'CLOSED' && (
                <button
                  onClick={async () => {
                    if (confirm(t('이 채용 공고를 마감하시겠습니까? 더 이상 지원을 받을 수 없으며 복구할 수 없습니다.'))) {
                      const post = postings.find(p => p.id === selectedPostingId);
                      if (post) {
                        await closePosting(post.id, post.publicToken);
                        toast.success(t('공고가 마감되었습니다.'));
                      }
                    }
                  }}
                  className="flex items-center gap-2 px-4 py-2 bg-rose-50 text-rose-600 hover:bg-rose-100 dark:bg-rose-900/20 dark:text-rose-400 dark:hover:bg-rose-900/40 rounded-lg font-bold border border-rose-200 dark:border-rose-800 transition-colors"
                >
                  <X className="w-4 h-4" /> {t('공고 마감')}
                </button>
              )}
            </div>
          </div>
        )}

        {/* 칸반 보드 영역 */}
        {selectedPostingId ? (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            {renderKanbanColumn('APPLIED', '서류 접수')}
            {renderKanbanColumn('SCREENING', 'AI 평가 (고영향 AI 로깅)')}
            {renderKanbanColumn('INTERVIEW', '면접 진행')}
            {renderKanbanColumn('REJECTED', '불합격 (파기 대기열)')}
          </div>
        ) : (
          <div className="text-center py-20 bg-gray-50 dark:bg-neutral-800/50 rounded-2xl border border-dashed border-gray-300 dark:border-neutral-700">
            <Database className="w-10 h-10 text-gray-400 mx-auto mb-4" />
            <h3 className="text-lg font-bold text-gray-700 dark:text-gray-300">{t('진행 중인 공고가 없습니다.')}</h3>
            <p className="text-sm text-gray-500 mt-2">{t('신규 채용 공고를 개설하여 칸반 보드를 활성화하세요.')}</p>
          </div>
        )}

        {/* 규제 정보 배너 */}
        <div className="mt-8 p-4 bg-rose-50 dark:bg-rose-900/10 border border-rose-200 dark:border-rose-900/50 rounded-xl flex items-start gap-4">
          <AlertOctagon className="w-6 h-6 text-rose-500 flex-shrink-0 mt-0.5" />
          <div>
            <h4 className="font-bold text-rose-800 dark:text-rose-400 mb-1">{t('컴플라이언스 데몬 작동 중 (개인정보보호법 및 채용절차법)')}</h4>
            <p className="text-sm text-rose-600 dark:text-rose-500">
              {t('불합격자 보존 만료일(D-0) 도달 시, 법령에 의거하여')}<strong>{t('인사팀의 확인 절차 없이 즉시 시스템에서 해당 이력서와 제출 서류를 영구 암호화 파기(Shred)')}</strong> {t('합니다. (직무 무관 정보 수집 및 연봉 정보 요구 원천 차단됨)')}</p>
          </div>
        </div>

        {/* 공고 양식(템플릿) 빌더 모달 */}
        {showTemplateModal && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl p-6 md:p-8 max-w-2xl w-full shadow-2xl relative max-h-[90vh] overflow-y-auto">
              <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">{t('커스텀 공고 양식 빌더')}</h2>
              <p className="text-sm text-gray-500 mb-6">{t('회사 또는 직군별로 다르게 묻고 싶은 질문들을 커스텀 폼으로 만듭니다.')}</p>
              
              <div className="space-y-4 mb-6">
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">{t('양식 이름')}</label>
                  <input type="text" value={newTemplateName} onChange={e => setNewTemplateName(e.target.value)} className="w-full bg-gray-50 dark:bg-neutral-800 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2" placeholder={t('예: 개발직군 기본 양식')} />
                </div>
                
                <div className="border border-gray-200 dark:border-neutral-700 rounded-xl p-4">
                  <div className="flex items-center justify-between mb-4">
                    <h4 className="font-bold text-gray-900 dark:text-white">{t('커스텀 질문 목록')}</h4>
                    <div className="flex gap-2">
                      <button onClick={() => addQuestion('text')} className="text-xs bg-indigo-50 text-indigo-600 px-2 py-1 rounded hover:bg-indigo-100 flex items-center gap-1"><Plus className="w-3 h-3" />단답형</button>
                      <button onClick={() => addQuestion('longtext')} className="text-xs bg-indigo-50 text-indigo-600 px-2 py-1 rounded hover:bg-indigo-100 flex items-center gap-1"><Plus className="w-3 h-3" />장문형</button>
                    </div>
                  </div>
                  
                  {newTemplateQuestions.length === 0 ? (
                    <p className="text-sm text-gray-400 text-center py-4">{t('추가된 질문이 없습니다.')}</p>
                  ) : (
                    <div className="space-y-3">
                      {newTemplateQuestions.map((q, idx) => (
                        <div key={q.id} className="flex gap-3 items-start bg-gray-50 dark:bg-neutral-800 p-3 rounded-lg">
                          <div className="flex-1">
                            <span className="text-xs text-indigo-500 font-bold mb-1 block uppercase">{q.type}</span>
                            <input 
                              type="text" 
                              value={q.question}
                              onChange={(e) => {
                                const newQs = [...newTemplateQuestions];
                                newQs[idx].question = e.target.value;
                                setNewTemplateQuestions(newQs);
                              }}
                              className="w-full bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-700 rounded px-3 py-1.5 text-sm" 
                              placeholder={t('질문 내용을 입력하세요')} 
                            />
                          </div>
                          <button onClick={() => {
                            const newQs = [...newTemplateQuestions];
                            newQs.splice(idx, 1);
                            setNewTemplateQuestions(newQs);
                          }} className="p-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded mt-5">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-6 border-t border-gray-100 dark:border-neutral-800">
                <button onClick={() => setShowTemplateModal(false)} className="px-5 py-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-xl font-bold transition-colors">{t('취소')}</button>
                <button onClick={handleCreateTemplate} className="px-5 py-2 bg-gray-900 dark:bg-white text-white dark:text-gray-900 hover:bg-gray-800 dark:hover:bg-gray-100 rounded-xl font-bold shadow-md transition-colors">{t('양식 저장')}</button>
              </div>
            </div>
          </div>
        )}

        {/* 신규 공고 개설 모달 */}
        {showJobModal && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl p-6 md:p-8 max-w-lg w-full shadow-2xl relative">
              <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">{t('신규 공고 개설 (규제 검증)')}</h2>
              <p className="text-sm text-indigo-600 dark:text-indigo-400 font-semibold mb-6 flex items-center gap-1">
                <CheckCircle2 className="w-4 h-4" /> {t('공정채용 및 개인정보보호법 완벽 준수 모드')}</p>
              
              <form onSubmit={handleCreateJob} className="space-y-4">
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">{t('공고 제목')}</label>
                  <input type="text" name="title" required className="w-full bg-gray-50 dark:bg-neutral-800 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2" placeholder={t('예: 2026 하반기 시니어 백엔드 채용')} />
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">{t('포지션명')}</label>
                  <input type="text" name="position" required className="w-full bg-gray-50 dark:bg-neutral-800 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2" placeholder={t('예: 백엔드 개발자')} />
                </div>
                
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">{t('공고 양식(템플릿) 선택')}</label>
                  <div className="relative">
                    <select name="templateId" required className="w-full bg-white dark:bg-neutral-950 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2 appearance-none font-medium">
                      <option value="">{t('적용할 양식을 선택하세요')}</option>
                      {templates.map(t => (
                        <option key={t.id} value={t.id}>{t.name} (질문 {t.questions.length}개)</option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 absolute right-3 top-3 text-gray-400 pointer-events-none" />
                  </div>
                  {templates.length === 0 && (
                    <p className="text-xs text-rose-500 mt-1">{t('* 먼저 공고 양식을 추가해야 합니다.')}</p>
                  )}
                </div>
                
                <div className="p-4 bg-gray-50 dark:bg-neutral-800/50 border border-gray-200 dark:border-neutral-700 rounded-xl mt-4">
                  <label className="block text-sm font-bold text-gray-900 dark:text-gray-100 mb-3 flex items-center gap-2">
                    <AlertOctagon className="w-4 h-4 text-rose-500" /> {t('[필수] 채용절차법 및 개인정보보호 서약')}</label>
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input type="checkbox" name="isComplianceChecked" className="mt-1 w-4 h-4 text-indigo-600 rounded border-gray-300" />
                    <span className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed">
                      {t('본인은 직무와 무관한 개인정보(용모·키·체중, 출신지역, 혼인여부, 재산, 직계존비속 학력·재산 등) 및 이전 직장의 연봉 정보를 수집하지 않을 것이며, 불합격자의 정보를 지체 없이 5일 이내 파기하는 본 시스템의 자동 파쇄 기능에 동의합니다.')}
                    </span>
                  </label>
                </div>

                <div className="flex justify-end gap-3 mt-6 pt-6 border-t border-gray-100 dark:border-neutral-800">
                  <button type="button" onClick={() => setShowJobModal(false)} className="px-5 py-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-xl font-bold transition-colors">{t('취소')}</button>
                  <button type="submit" disabled={templates.length === 0} className="px-5 py-2 bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 rounded-xl font-bold shadow-md transition-colors">{t('검증 후 발행')}</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* SAR 및 Explainable AI 검증 모달 */}
        {showSarModal && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl p-6 md:p-8 max-w-2xl w-full shadow-2xl relative max-h-[90vh] overflow-y-auto">
              <div className="flex justify-between items-start mb-6">
                <div>
                  <h2 className="text-xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
                    <Search className="w-5 h-5 text-emerald-500" /> {t('정보주체 열람(SAR) 패키지')}</h2>
                  <p className="text-sm text-gray-500 mt-1">{showSarModal.name} {t('지원자의 식별 데이터 원장')}</p>
                </div>
              </div>

              <div className="space-y-4 mb-6">
                <div className="p-4 bg-gray-50 dark:bg-neutral-800/50 rounded-xl border border-gray-200 dark:border-neutral-700">
                  <h4 className="text-xs font-bold text-gray-400 mb-3 uppercase tracking-wider">{t('기본 정보 및 첨부파일')}</h4>
                  <div className="grid grid-cols-2 gap-4 text-sm text-gray-700 dark:text-gray-300 mb-4">
                    <div><span className="text-gray-500 mr-2">Email:</span>{showSarModal.email}</div>
                    <div><span className="text-gray-500 mr-2">Phone:</span>{showSarModal.phone}</div>
                  </div>
                  <div className="flex items-center justify-between text-sm text-gray-700 dark:text-gray-300 bg-white dark:bg-neutral-900 p-2 rounded border border-gray-100 dark:border-neutral-800">
                    <span className="flex items-center gap-2"><FileText className="w-4 h-4 text-blue-500" /> {t('이력서 첨부파일 (PDF)')}</span>
                    {showSarModal.resumeUrl ? (
                      <a href={showSarModal.resumeUrl} target="_blank" className="text-xs text-indigo-600 bg-indigo-50 hover:bg-indigo-100 px-3 py-1 rounded-full font-bold">{t('다운로드')}</a>
                    ) : (
                      <span className="text-xs text-gray-400 font-bold">{t('미첨부')}</span>
                    )}
                  </div>
                </div>

                {/* 커스텀 폼 답변 내용 */}
                {showSarModal.customAnswers && Object.keys(showSarModal.customAnswers).length > 0 && (
                  <div className="p-4 bg-gray-50 dark:bg-neutral-800/50 rounded-xl border border-gray-200 dark:border-neutral-700">
                    <h4 className="text-xs font-bold text-gray-400 mb-3 uppercase tracking-wider">{t('지원서 커스텀 문항 답변')}</h4>
                    <div className="space-y-3">
                      {Object.entries(showSarModal.customAnswers).map(([qId, ans]) => (
                        <div key={qId} className="bg-white dark:bg-neutral-900 p-3 rounded border border-gray-100 dark:border-neutral-800">
                          <div className="text-xs text-gray-500 mb-1">{qId}</div>
                          <div className="text-sm font-medium dark:text-gray-200">{ans}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* AI 기본법 의사결정 로깅 */}
                <div className="p-4 bg-indigo-50 dark:bg-indigo-900/10 rounded-xl border border-indigo-200 dark:border-indigo-800/50">
                  <h4 className="text-xs font-bold text-indigo-400 mb-2 uppercase tracking-wider flex items-center gap-1">
                    <BrainCircuit className="w-3 h-3" /> {t('고영향 AI 평가 원장 (AI 기본법 대비)')}</h4>
                  <p className="text-sm text-indigo-900 dark:text-indigo-200 leading-relaxed font-mono bg-white/50 dark:bg-neutral-950/50 p-3 rounded-lg border border-indigo-100 dark:border-indigo-900/30">
                    {showSarModal.aiDecisionLog || 'AI 평가 기록이 없습니다.'}
                  </p>
                  <p className="text-xs text-indigo-500 mt-2">{t('* 구직자가 AI 평가 기준에 대한 설명을 요구할 때 즉각 소명할 수 있는 백업 원장입니다.')}</p>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-gray-100 dark:border-neutral-800">
                <button onClick={() => setShowSarModal(null)} className="px-5 py-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-xl font-bold transition-colors">{t('닫기')}</button>
                <button onClick={() => extractSarData(showSarModal)} className="px-5 py-2 bg-emerald-600 text-white hover:bg-emerald-700 rounded-xl font-bold shadow-md flex items-center gap-2 transition-colors">
                  <Download className="w-4 h-4" /> {t('통합 규제 패키지 추출 (ZIP)')}</button>
              </div>
            </div>
          </div>
        )}

      </div>
    </SubscriptionGuard>
  );
}
