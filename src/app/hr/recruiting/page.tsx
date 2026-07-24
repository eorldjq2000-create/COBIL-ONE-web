'use client';

import React, { useState } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, UserPlus, Database, AlertOctagon, BrainCircuit, Download, Search, FileText, Settings, Copy, CheckCircle2, ChevronDown, Plus, Trash2, X, Edit2, Calendar, Loader2, HelpCircle } from "lucide-react";
import Link from "next/link";
import { toast } from 'react-hot-toast';
import { useLanguage } from "@/contexts/LanguageContext";
import { useRecruitingAts, Candidate, JobTemplate, JobPosting } from '@/hooks/useRecruitingAts';
import { useAuth } from '@/contexts/AuthContext';
import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import { LocalAiManager } from '@/lib/webllm';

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
    updatePosting,
    closePosting,
    updateCandidateStage,
    aiTokenBalance
  } = useRecruitingAts();

  const [showJobModal, setShowJobModal] = useState<JobPosting | 'NEW' | null>(null);
  const [listFilter, setListFilter] = useState<'ACTIVE' | 'CLOSED'>('ACTIVE');
  const [startMonth, setStartMonth] = useState<string>('');
  const [endMonth, setEndMonth] = useState<string>('');
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [showSarModal, setShowSarModal] = useState<Candidate | null>(null);

  // Template Builder State
  const [newTemplateName, setNewTemplateName] = useState('');
  const [newTemplateQuestions, setNewTemplateQuestions] = useState<JobTemplate['questions']>([]);

  // Drag & Drop State
  const [draggedCandidateId, setDraggedCandidateId] = useState<string | null>(null);

  // AI Evaluation State
  const [isAiEvaluating, setIsAiEvaluating] = useState(false);

  const handleSaveJob = async (e: React.FormEvent) => {
    e.preventDefault();
    const fd = new FormData(e.target as HTMLFormElement);
    const title = fd.get('title') as string;
    const position = fd.get('position') as string;
    const templateId = fd.get('templateId') as string;
    const isComplianceChecked = fd.get('isComplianceChecked') === 'on';
    
    const hasDeadline = fd.get('hasDeadline') !== 'on'; // if 'on' it means "무기한" is checked
    const deadlineStr = fd.get('deadline') as string;
    let deadline = null;
    if (hasDeadline && deadlineStr) {
      deadline = new Date(deadlineStr + ':00+09:00').toISOString();
    }
    
    const experienceLevel = fd.getAll('experienceLevel') as string[];
    const education = fd.get('education') as string;
    const employmentType = fd.get('employmentType') as string;
    const salaryDesc = fd.get('salaryDesc') as string;
    const location = fd.get('location') as string;

    if (!isComplianceChecked && showJobModal === 'NEW') {
      alert(t('[컴플라이언스 위반] 채용절차법 준수 서약에 동의해야 합니다.'));
      return;
    }
    
    if (showJobModal === 'NEW' && !templateId) {
      alert(t('공고 양식(템플릿)을 선택해주세요.'));
      return;
    }

    const jobData: any = {
      title,
      position,
      deadline,
      experienceLevel,
      education,
      employmentType,
      salaryDesc,
      location,
    };
    if (showJobModal === 'NEW') {
      jobData.templateId = templateId;
      jobData.isComplianceChecked = isComplianceChecked;
      await createPosting(jobData);
      toast.success(t('✅ 공고가 발행되었습니다.'));
    } else if (typeof showJobModal === 'object' && showJobModal !== null) {
      await updatePosting(showJobModal.id, jobData, showJobModal.publicToken);
      toast.success(t('✅ 공고가 수정되었습니다.'));
    }
    
    setShowJobModal(null);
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

  const extractSarData = async (candidate: Candidate) => {
    try {
      const zip = new JSZip();
      
      let infoText = `[지원자 정보]\n이름: ${candidate.name}\n이메일: ${candidate.email}\n전화번호: ${candidate.phone}\n\n`;
      
      if (candidate.customAnswers) {
        infoText += `[지원서 커스텀 문항 답변]\n`;
        Object.entries(candidate.customAnswers).forEach(([q, a]) => {
          infoText += `Q: ${q}\nA: ${a}\n\n`;
        });
      }
      infoText += `[AI 평가 원장 (Explainable AI)]\n${candidate.aiDecisionLog || 'AI 평가 기록이 없습니다.'}\n`;
      
      zip.file(`${candidate.name}_식별데이터_원장.txt`, infoText);

      if (candidate.resumeUrl) {
        try {
          const resumeRes = await fetch(candidate.resumeUrl);
          const resumeBlob = await resumeRes.blob();
          zip.file(`${candidate.name}_이력서.pdf`, resumeBlob);
        } catch (err) {
          zip.file(`${candidate.name}_이력서_다운로드_실패.txt`, `보안(CORS) 정책으로 인해 파일을 직접 압축하지 못했습니다.\n아래 원본 링크에서 확인해주세요:\n${candidate.resumeUrl}`);
        }
      }
      
      if (candidate.photoUrl) {
        try {
          const photoRes = await fetch(candidate.photoUrl);
          const photoBlob = await photoRes.blob();
          zip.file(`${candidate.name}_증명사진.jpg`, photoBlob);
        } catch (err) {
          zip.file(`${candidate.name}_증명사진_다운로드_실패.txt`, `보안(CORS) 정책으로 인해 파일을 직접 압축하지 못했습니다.\n아래 원본 링크에서 확인해주세요:\n${candidate.photoUrl}`);
        }
      }
      
      const content = await zip.generateAsync({ type: 'blob' });
      saveAs(content, `${candidate.name}_SAR_패키지.zip`);
      
      toast.success(t('통합 규제 패키지가 ZIP으로 추출되었습니다.'));
      setShowSarModal(null);
    } catch (e) {
      console.error('SAR extraction error:', e);
      toast.error(t('ZIP 파일 생성 중 오류가 발생했습니다. (CORS 문제일 수 있습니다)'));
    }
  };

  const copyPublicLink = () => {
    if (!companyCode || !selectedPostingId) return;
    const url = `https://cobilone.cobil.kr/apply/${companyCode}/${selectedPostingId}`;
    navigator.clipboard.writeText(url);
    toast.success(t('🔗 배포용 지원서 고유 링크가 복사되었습니다.'));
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

  const handleAiEvaluation = async (candidate: Candidate) => {
    setIsAiEvaluating(true);
    toast.loading(t('AI 코인 결제 및 심사 준비 중...'), { id: 'ai-eval' });
    try {
      const res = await fetch('/api/hr/recruiting', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'DEDUCT_AI_COIN', payload: {} })
      });
      if (!res.ok) {
        if (res.status === 402) throw new Error('AI 코인이 부족합니다. 결제 설정에서 충전해주세요.');
        throw new Error('코인 차감 서버 오류');
      }
      
      toast.success(t('100 코인 결제가 완료되었습니다.'), { id: 'ai-eval' });
      await new Promise(resolve => setTimeout(resolve, 1500));
      
      toast.loading(t('Web-LLM 모델 로딩 및 AI 이력서 심사 진행 중... (최초 로딩 시 수십 초가 소요될 수 있습니다)'), { id: 'ai-eval' });
      const aiManager = LocalAiManager.getInstance();
      const engine = await aiManager.initEngine();
      
      const activePosting = postings.find(p => p.id === selectedPostingId);
      const jdText = activePosting ? `
[채용 공고 (Job Description)]
- 공고명: ${activePosting.title}
- 모집 직무: ${activePosting.position}
- 요구 경력: ${Array.isArray(activePosting.experienceLevel) ? activePosting.experienceLevel.join(', ') : activePosting.experienceLevel}
- 요구 학력: ${activePosting.education}
- 고용 형태: ${activePosting.employmentType}
` : '';

      const systemPrompt = `[역할 정의]
당신은 15년 차 전문 HR 채용 매니저이자 데이터 기반의 객관적인 이력서 평가 AI입니다.
전달받은 [채용 공고(Job Description)]와 [지원자 이력서]를 엄격히 대조하여 공정하고 일관성 있게 심사합니다.

[평가 원칙]
1. 오직 채용 공고에 명시된 요구사항과 지원자가 이력서에 기술한 '사실(Fact)'만을 바탕으로 평가하세요.
2. 추측이나 과장된 해석은 배제하며, 지원자가 언급하지 않은 역량은 '미확인/부족'으로 처리합니다.
3. 성별, 나이, 출신지, 사진 등 직무와 무관한 요소는 평가에 일절 반영하지 않습니다.
4. 점수는 반드시 지정된 가중치에 따라 계산하며, 평가 근거는 이력서 내부 문장을 인용하여 제시합니다.

[평가 루브릭 (총점 100점)]
1. 필수 자격요건 충족도 (30점): JD의 필수 우대/자격 조건과의 직접적인 일치 여부
2. 직무 경력 및 성과 연관성 (30점): 이전 역할과의 정합성 및 수치화된 성과(KPI) 기여도
3. 전문 기술 및 도구 숙련도 (20점): 요구되는 기술 스택/툴 사용 경험의 깊이
4. 조직 적합성 및 성장 가능성 (10점): 프로젝트 수행 방식 및 직무에 대한 이해도
5. 문서 전달력 및 구체성 (10점): 경험 기술의 구체성 및 정갈함

[합격 판정 기준]
- 80점 이상: PASS (면접 추천)
- 65점 이상 ~ 79점: HOLD (재검토/비교 필요)
- 64점 이하: REJECT (불합격)

[출력 형식 제약]
반드시 아래의 JSON 포맷으로만 응답하세요. 다른 설명이나 인사말, 마크다운 블록 기호는 절대 포함하지 마세요.
{
  "total_score": 0,
  "decision": "PASS | HOLD | REJECT",
  "scores": {
    "requirements": 0,
    "experience": 0,
    "skills": 0,
    "fit": 0,
    "documentation": 0
  },
  "reasoning": "평가 근거 문장..."
}`;
      
      let userPrompt = `${jdText}\n[지원자 답변 정보]\n지원자 이름: ${candidate.name}\n`;
      if (candidate.customAnswers && Object.keys(candidate.customAnswers).length > 0) {
        Object.entries(candidate.customAnswers).forEach(([q, a]) => {
          userPrompt += `Q: ${q}\nA: ${a}\n`;
        });
      } else {
        userPrompt += `커스텀 답변 없음\n`;
      }
      
      const replyMsg = await engine.chat.completions.create({
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt }
        ],
        temperature: 0.1
      });
      
      let rawReply = replyMsg.choices[0].message.content || "{}";
      rawReply = rawReply.replace(/```json/gi, '').replace(/```/g, '').trim();
      let formattedReply = rawReply;
      try {
        const parsed = JSON.parse(rawReply);
        formattedReply = JSON.stringify(parsed, null, 2);
      } catch (e) {
        console.warn('Failed to parse AI JSON reply:', rawReply);
      }
      
      await updateCandidateStage(candidate.id, candidate.stage, formattedReply);
      toast.success(t('AI 이력서 심사가 완료되었습니다. (100 코인 사용)'), { id: 'ai-eval' });
      
      setShowSarModal({ ...candidate, aiDecisionLog: formattedReply });
      
    } catch (e: any) {
      console.error('AI eval error:', e);
      toast.error(`AI 심사 실패: ${e.message}`, { id: 'ai-eval' });
    } finally {
      setIsAiEvaluating(false);
    }
  };

  const renderAiDecision = (logStr: string) => {
    try {
      const data = JSON.parse(logStr);
      if (data && typeof data.total_score !== 'undefined') {
        return (
          <div className="space-y-4">
            <div className="flex items-center justify-between bg-white dark:bg-neutral-900 p-3 rounded-lg border border-indigo-100 dark:border-indigo-900/30 shadow-sm">
              <div className="flex items-center gap-3">
                <div className="text-3xl font-black text-indigo-600 dark:text-indigo-400">{data.total_score}{t('점')}</div>
                <div className={`px-3 py-1 rounded-full text-xs font-bold ${
                  data.decision === 'PASS' ? 'bg-emerald-100 text-emerald-700' :
                  data.decision === 'HOLD' ? 'bg-amber-100 text-amber-700' :
                  'bg-red-100 text-red-700'
                }`}>{data.decision}</div>
              </div>
            </div>
            
            <div className="space-y-2 bg-white dark:bg-neutral-900 p-3 rounded-lg border border-indigo-100 dark:border-indigo-900/30 shadow-sm">
              <div className="text-xs font-bold text-gray-500 mb-2">{t('세부 평가 항목')}</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-2 text-xs">
                <div className="flex justify-between items-center"><span className="text-gray-600 dark:text-gray-400">{t('필수 요건')} (30)</span><span className="font-bold dark:text-gray-200">{data.scores?.requirements || 0}</span></div>
                <div className="flex justify-between items-center"><span className="text-gray-600 dark:text-gray-400">{t('직무 경험')} (30)</span><span className="font-bold dark:text-gray-200">{data.scores?.experience || 0}</span></div>
                <div className="flex justify-between items-center"><span className="text-gray-600 dark:text-gray-400">{t('기술 숙련')} (20)</span><span className="font-bold dark:text-gray-200">{data.scores?.skills || 0}</span></div>
                <div className="flex justify-between items-center"><span className="text-gray-600 dark:text-gray-400">{t('조직 적합')} (10)</span><span className="font-bold dark:text-gray-200">{data.scores?.fit || 0}</span></div>
                <div className="flex justify-between items-center"><span className="text-gray-600 dark:text-gray-400">{t('문서 작성')} (10)</span><span className="font-bold dark:text-gray-200">{data.scores?.documentation || 0}</span></div>
              </div>
            </div>

            <div className="bg-white dark:bg-neutral-900 p-3 rounded-lg border border-indigo-100 dark:border-indigo-900/30 shadow-sm text-sm text-indigo-900 dark:text-indigo-200 leading-relaxed">
              <div className="font-bold mb-1 text-indigo-700 dark:text-indigo-300">{t('평가 요약')}</div>
              {data.reasoning}
            </div>
          </div>
        );
      }
    } catch(e) {}
    
    return <p className="text-sm text-indigo-900 dark:text-indigo-200 leading-relaxed font-mono bg-white/50 dark:bg-neutral-950/50 p-3 rounded-lg border border-indigo-100 dark:border-indigo-900/30 whitespace-pre-wrap">{logStr}</p>;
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

  const filteredPostings = postings.filter(p => {
    if (listFilter === 'ACTIVE') {
      return p.status !== 'CLOSED';
    } else {
      if (p.status !== 'CLOSED') return false;
      if (startMonth || endMonth) {
        if (!p.createdAt) return false;
        const d = p.createdAt.toDate ? p.createdAt.toDate() : new Date(p.createdAt);
        const pMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        
        if (startMonth && pMonth < startMonth) return false;
        if (endMonth && pMonth > endMonth) return false;
      }
      return true;
    }
  });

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
          <div className="flex items-end gap-3">
            <div className="relative group flex items-center mb-1">
              <div className="p-2 text-gray-400 hover:text-indigo-500 cursor-help transition-colors">
                <HelpCircle className="w-5 h-5" />
              </div>
              <div className="absolute right-0 top-full mt-2 w-72 p-4 bg-gray-800 dark:bg-black border border-gray-700 text-white text-sm rounded-xl shadow-2xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-50 pointer-events-none">
                <p className="font-bold mb-1">{t('💡 드래그 앤 드롭 이동 안내')}</p>
                <p className="text-gray-300 leading-relaxed">
                  {t('지원자 카드를 마우스로 꾹 누른 상태에서 옆 칸(면접 진행, 합격 등)으로 드래그 앤 드롭(끌어다 놓기)하시면 지원자의 심사 상태를 즉시 변경할 수 있습니다.')}
                </p>
              </div>
            </div>
            <button 
              onClick={() => setShowTemplateModal(true)}
              className="flex items-center gap-2 px-4 py-2.5 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-700 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-neutral-800 rounded-xl font-bold transition-all mb-0.5"
            >
              <Settings className="w-4 h-4" /> {t('공고 양식 빌더')}
            </button>
            <div className="flex flex-col items-end gap-1.5">
              {aiTokenBalance !== null && (
                <div className="text-xs font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5 px-2 bg-indigo-50 dark:bg-indigo-900/30 rounded-full py-0.5">
                  <BrainCircuit className="w-3 h-3" /> {t('AI 코인 잔여량:')} <span className="text-indigo-700 dark:text-indigo-300">{aiTokenBalance.toLocaleString()}</span>
                </div>
              )}
              <button 
                onClick={() => setShowJobModal('NEW')}
                className="flex items-center gap-2 px-5 py-2.5 bg-indigo-600 text-white hover:bg-indigo-700 rounded-xl font-bold shadow-md transition-all"
              >
                <UserPlus className="w-5 h-5" /> {t('신규 채용 공고 개설')}
              </button>
            </div>
          </div>
        </div>

        {/* 공고 리스트 (드롭다운 & 아코디언 뷰) */}
        <div className="mb-6">
          <div className="flex gap-2 mb-4">
            <button
              onClick={() => { setListFilter('ACTIVE'); setSelectedPostingId(null); }}
              className={`px-4 py-2 rounded-lg font-bold text-sm transition-all ${listFilter === 'ACTIVE' ? 'bg-indigo-600 text-white shadow-md' : 'bg-gray-100 dark:bg-neutral-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-neutral-700'}`}
            >
              {t('진행 중인 공고')}
            </button>
            <button
              onClick={() => { setListFilter('CLOSED'); setSelectedPostingId(null); }}
              className={`px-4 py-2 rounded-lg font-bold text-sm transition-all ${listFilter === 'CLOSED' ? 'bg-gray-600 text-white shadow-md' : 'bg-gray-100 dark:bg-neutral-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-neutral-700'}`}
            >
              {t('마감된 공고')}
            </button>
            
            {listFilter === 'CLOSED' && (
              <div className="ml-4 flex items-center gap-2 bg-gray-50 dark:bg-neutral-800 p-1.5 rounded-lg border border-gray-200 dark:border-neutral-700">
                <input 
                  type="month" 
                  value={startMonth}
                  onChange={e => setStartMonth(e.target.value)}
                  className="px-2 py-1 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-700 rounded text-sm text-gray-700 dark:text-gray-300 outline-none focus:border-indigo-500 transition-colors"
                />
                <span className="text-gray-400 text-sm font-medium">~</span>
                <input 
                  type="month" 
                  value={endMonth}
                  onChange={e => setEndMonth(e.target.value)}
                  className="px-2 py-1 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-700 rounded text-sm text-gray-700 dark:text-gray-300 outline-none focus:border-indigo-500 transition-colors"
                />
                {(startMonth || endMonth) && (
                  <button 
                    onClick={() => { setStartMonth(''); setEndMonth(''); }} 
                    className="p-1 hover:bg-gray-200 dark:hover:bg-neutral-700 rounded-full text-gray-500 transition-colors"
                    title={t('초기화')}
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl overflow-hidden shadow-sm">
            {filteredPostings.length === 0 ? (
              <div className="p-8 text-center text-gray-500">{t('해당 기간에 공고가 없습니다.')}</div>
            ) : filteredPostings.map((post) => (
              <div key={post.id} className="border-b border-gray-100 dark:border-neutral-800 last:border-0">
                <div 
                  className={`flex items-center justify-between p-4 cursor-pointer hover:bg-gray-50 dark:hover:bg-neutral-800/50 transition-colors ${selectedPostingId === post.id ? 'bg-indigo-50/50 dark:bg-indigo-900/10' : ''}`}
                  onClick={() => setSelectedPostingId(selectedPostingId === post.id ? null : post.id)}
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-2 h-2 rounded-full ${post.status === 'CLOSED' ? 'bg-gray-400' : 'bg-emerald-500'}`} />
                    <span className="font-bold text-gray-900 dark:text-gray-100">{post.title}</span>
                    <span className="text-sm text-gray-500">{post.position}</span>
                  </div>
                  <div className="flex items-center gap-4">
                    {post.createdAt && (
                      <span className="text-xs text-gray-400 font-medium">
                        {post.createdAt.toDate ? post.createdAt.toDate().toLocaleDateString() : new Date(post.createdAt).toLocaleDateString()} {t('개설')}
                      </span>
                    )}
                    <ChevronDown className={`w-5 h-5 text-gray-400 transition-transform ${selectedPostingId === post.id ? 'rotate-180' : ''}`} />
                  </div>
                </div>
                
                {selectedPostingId === post.id && (
                  <div className="p-4 bg-gray-50 dark:bg-neutral-800/30 border-t border-gray-100 dark:border-neutral-800 space-y-4">
                    {/* 공고 요약표 */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 bg-white dark:bg-neutral-900 p-4 rounded-xl border border-gray-100 dark:border-neutral-800">
                      <div>
                        <div className="text-xs text-gray-500 mb-1">{t('마감 기한')}</div>
                        <div className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-indigo-500" />
                          {post.deadline ? new Date(post.deadline).toLocaleString() : t('상시 채용')}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-gray-500 mb-1">{t('경력')}</div>
                        <div className="text-sm font-bold text-gray-900 dark:text-white">{post.experienceLevel?.join(', ') || t('경력무관')}</div>
                      </div>
                      <div>
                        <div className="text-xs text-gray-500 mb-1">{t('학력')}</div>
                        <div className="text-sm font-bold text-gray-900 dark:text-white">{post.education || t('학력무관')}</div>
                      </div>
                      <div>
                        <div className="text-xs text-gray-500 mb-1">{t('급여/근무형태')}</div>
                        <div className="text-sm font-bold text-gray-900 dark:text-white">{post.salaryDesc || '-'} / {post.employmentType || '-'}</div>
                      </div>
                    </div>

                    {/* URL 및 액션 */}
                    <div className="flex items-center justify-between p-4 bg-indigo-50 dark:bg-indigo-900/10 border border-indigo-200 dark:border-indigo-800/50 rounded-xl">
                      <div className="flex items-center gap-3">
                        <Link className="w-5 h-5 text-indigo-600 dark:text-indigo-400" href={`/apply/${post.publicToken || `${companyCode}/${post.id}`}`} />
                        <div>
                          <h4 className="font-bold text-indigo-900 dark:text-indigo-200 flex items-center gap-2">
                            {t('외부 배포용 Public 링크')}
                            {post.status === 'CLOSED' && (
                              <span className="text-xs bg-gray-500 text-white px-2 py-0.5 rounded-full">{t('마감됨')}</span>
                            )}
                          </h4>
                          <p className="text-sm text-indigo-600 dark:text-indigo-400">cobilone.cobil.kr/apply/{post.publicToken || `${companyCode}/${post.id}`}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button 
                          onClick={(e) => {
                            e.stopPropagation();
                            const link = `https://cobilone.cobil.kr/apply/${post.publicToken || `${companyCode}/${post.id}`}`;
                            navigator.clipboard.writeText(link);
                            toast.success(t('공고 링크가 복사되었습니다.'));
                          }} 
                          className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-neutral-900 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 dark:hover:bg-indigo-900/30 rounded-lg font-bold border border-indigo-200 dark:border-indigo-800 transition-colors"
                        >
                          <Copy className="w-4 h-4" /> {t('링크 복사')}
                        </button>
                        
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setShowJobModal(post);
                          }}
                          className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-neutral-900 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-lg font-bold border border-gray-200 dark:border-neutral-700 transition-colors"
                        >
                          <Edit2 className="w-4 h-4" /> {t('수정')}
                        </button>
                        
                        {post.status !== 'CLOSED' && (
                          <button
                            onClick={async (e) => {
                              e.stopPropagation();
                              if (confirm(t('이 채용 공고를 즉시 마감하시겠습니까?'))) {
                                await closePosting(post.id, post.publicToken);
                                toast.success(t('공고가 마감되었습니다.'));
                              }
                            }}
                            className="flex items-center gap-2 px-4 py-2 bg-rose-50 text-rose-600 hover:bg-rose-100 dark:bg-rose-900/20 dark:text-rose-400 dark:hover:bg-rose-900/40 rounded-lg font-bold border border-rose-200 dark:border-rose-800 transition-colors"
                          >
                            <X className="w-4 h-4" /> {t('즉시 마감')}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* 칸반 보드 영역 */}
        {selectedPostingId ? (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            {renderKanbanColumn('APPLIED', t('서류 접수'))}
            {renderKanbanColumn('INTERVIEW', t('면접 진행'))}
            {renderKanbanColumn('HIRED', t('최종 합격'))}
            {renderKanbanColumn('REJECTED', t('불합격 (파기 대기열)'))}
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

        {/* 공고 생성/수정 모달 */}
        {showJobModal && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl p-6 md:p-8 max-w-2xl w-full shadow-2xl relative max-h-[90vh] overflow-y-auto">
              <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">
                {showJobModal === 'NEW' ? t('신규 공고 개설 (규제 검증)') : t('공고 상세 수정')}
              </h2>
              {showJobModal === 'NEW' && (
                <p className="text-sm text-indigo-600 dark:text-indigo-400 font-semibold mb-6 flex items-center gap-1">
                  <CheckCircle2 className="w-4 h-4" /> {t('공정채용 및 개인정보보호법 완벽 준수 모드')}
                </p>
              )}
              
              <form onSubmit={handleSaveJob} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">{t('공고 제목')}</label>
                    <input type="text" name="title" defaultValue={showJobModal !== 'NEW' ? showJobModal.title : ''} required className="w-full bg-gray-50 dark:bg-neutral-800 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2" placeholder={t('예: 2026 하반기 시니어 백엔드 채용')} />
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">{t('포지션명')}</label>
                    <input type="text" name="position" defaultValue={showJobModal !== 'NEW' ? showJobModal.position : ''} required className="w-full bg-gray-50 dark:bg-neutral-800 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2" placeholder={t('예: 백엔드 개발자')} />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-gray-100 dark:border-neutral-800 pt-4">
                  <div>
                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">{t('마감 기한')}</label>
                    <div className="flex gap-2 items-center">
                      <input 
                        type="datetime-local" 
                        name="deadline" 
                        defaultValue={showJobModal !== 'NEW' && showJobModal.deadline ? new Date(new Date(showJobModal.deadline).getTime() + 9*60*60*1000).toISOString().slice(0,16) : ''} 
                        className="flex-1 bg-gray-50 dark:bg-neutral-800 border border-gray-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-sm" 
                      />
                      <label className="flex items-center gap-1 text-sm text-gray-600 dark:text-gray-400">
                        <input type="checkbox" name="hasDeadline" defaultChecked={showJobModal !== 'NEW' && !showJobModal.deadline} className="rounded" /> {t('무기한')}
                      </label>
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">{t('경력 여부')}</label>
                    <div className="flex gap-4 mt-2">
                      {['신입', '경력', '경력무관'].map(opt => (
                        <label key={opt} className="flex items-center gap-1 text-sm text-gray-600 dark:text-gray-400">
                          <input type="checkbox" name="experienceLevel" value={opt} defaultChecked={showJobModal !== 'NEW' && showJobModal.experienceLevel?.includes(opt)} className="rounded text-indigo-600" /> {t(opt)}
                        </label>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">{t('학력')}</label>
                    <input type="text" name="education" defaultValue={showJobModal !== 'NEW' ? showJobModal.education : ''} className="w-full bg-gray-50 dark:bg-neutral-800 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2" placeholder={t('예: 학력무관, 대졸 이상')} />
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">{t('근무형태')}</label>
                    <input type="text" name="employmentType" defaultValue={showJobModal !== 'NEW' ? showJobModal.employmentType : ''} className="w-full bg-gray-50 dark:bg-neutral-800 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2" placeholder={t('예: 정규직, 계약직')} />
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">{t('급여')}</label>
                    <input type="text" name="salaryDesc" defaultValue={showJobModal !== 'NEW' ? showJobModal.salaryDesc : ''} className="w-full bg-gray-50 dark:bg-neutral-800 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2" placeholder={t('예: 면접 후 결정, 4000만원')} />
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">{t('근무지역')}</label>
                    <input type="text" name="location" defaultValue={showJobModal !== 'NEW' ? showJobModal.location : ''} className="w-full bg-gray-50 dark:bg-neutral-800 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2" placeholder={t('예: 서울 강남구 / 재택')} />
                  </div>
                </div>
                
                {showJobModal === 'NEW' && (
                  <>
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
                  </>
                )}

                <div className="flex justify-end gap-3 mt-6 pt-6 border-t border-gray-100 dark:border-neutral-800">
                  <button type="button" onClick={() => setShowJobModal(null)} className="px-5 py-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-xl font-bold transition-colors">{t('취소')}</button>
                  <button type="submit" disabled={showJobModal === 'NEW' && templates.length === 0} className="px-5 py-2 bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 rounded-xl font-bold shadow-md transition-colors">
                    {showJobModal === 'NEW' ? t('검증 후 발행') : t('변경사항 저장')}
                  </button>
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
                  <div className="flex gap-4">
                    <div className="flex-1 space-y-4">
                      <div className="text-sm text-gray-700 dark:text-gray-300 space-y-2">
                        <div className="font-bold text-base text-gray-900 dark:text-white mb-2">{showSarModal.name} {t('지원자')}</div>
                        <div className="flex items-center gap-4">
                          <div><span className="text-gray-500 mr-1">Email:</span>{showSarModal.email}</div>
                          <div><span className="text-gray-500 mr-1">Phone:</span>{showSarModal.phone}</div>
                        </div>
                      </div>
                      
                      <div className="flex items-center justify-between text-sm text-gray-700 dark:text-gray-300 bg-white dark:bg-neutral-900 p-2 rounded border border-gray-100 dark:border-neutral-800">
                        <span className="flex items-center gap-2"><FileText className="w-4 h-4 text-blue-500" /> {t('이력서 첨부파일 (PDF)')}</span>
                        {showSarModal.resumeUrl ? (
                          <a href={`/api/assets?url=${encodeURIComponent(showSarModal.resumeUrl)}`} target="_blank" className="text-xs text-indigo-600 bg-indigo-50 hover:bg-indigo-100 px-3 py-1 rounded-full font-bold">{t('다운로드')}</a>
                        ) : (
                          <span className="text-xs text-gray-400 font-bold">{t('미첨부')}</span>
                        )}
                      </div>
                    </div>

                    {showSarModal.photoUrl && (
                      <div className="w-24 md:w-32 flex-shrink-0">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img 
                          src={`/api/assets?url=${encodeURIComponent(showSarModal.photoUrl)}`} 
                          alt={showSarModal.name} 
                          className="w-full aspect-[3/4] object-cover rounded-lg shadow-sm border border-gray-200 dark:border-neutral-700"
                          onError={(e) => {
                            (e.currentTarget.parentElement as HTMLDivElement).style.display = 'none';
                          }}
                        />
                      </div>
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

                {/* AI 이력서 심사 */}
                <div className="p-4 bg-indigo-50 dark:bg-indigo-900/10 rounded-xl border border-indigo-200 dark:border-indigo-800/50">
                  <div className="flex justify-between items-center mb-2">
                    <h4 className="text-xs font-bold text-indigo-400 uppercase tracking-wider flex items-center gap-1">
                      <BrainCircuit className="w-3 h-3" /> {t('AI 이력서 심사')}
                    </h4>
                    <button 
                      onClick={() => handleAiEvaluation(showSarModal)}
                      disabled={isAiEvaluating}
                      className={`px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-full transition-colors flex items-center gap-1 shadow-sm ${isAiEvaluating ? 'opacity-50 cursor-not-allowed' : ''}`}
                    >
                      {isAiEvaluating ? (
                        <><Loader2 className="w-3 h-3 animate-spin" /> {t('심사 중...')}</>
                      ) : (
                        <><BrainCircuit className="w-3 h-3" /> {showSarModal.aiDecisionLog ? t('AI 심사 재실행 (-100 코인)') : t('AI 심사 실행 (-100 코인)')}</>
                      )}
                    </button>
                  </div>
                  <div className="mt-4">
                    {isAiEvaluating ? (
                      <p className="text-sm text-indigo-900 dark:text-indigo-200 leading-relaxed font-mono bg-white/50 dark:bg-neutral-950/50 p-3 rounded-lg border border-indigo-100 dark:border-indigo-900/30">
                        <span className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400">
                          <Loader2 className="w-4 h-4 animate-spin" />
                          {t('브라우저 전용 로컬 AI(Web-LLM) 모델을 로드하고 심사평을 작성하고 있습니다... (최초 로딩 시 수십 초가 소요될 수 있습니다)')}
                        </span>
                      </p>
                    ) : showSarModal.aiDecisionLog ? (
                      renderAiDecision(showSarModal.aiDecisionLog)
                    ) : (
                      <p className="text-sm text-indigo-900 dark:text-indigo-200 leading-relaxed font-mono bg-white/50 dark:bg-neutral-950/50 p-3 rounded-lg border border-indigo-100 dark:border-indigo-900/30">
                        {t('AI 심사를 실행하여 지원서의 객관적인 강점과 리스크를 분석해보세요.')}
                      </p>
                    )}
                  </div>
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
