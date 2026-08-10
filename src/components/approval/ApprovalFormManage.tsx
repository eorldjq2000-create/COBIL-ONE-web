"use client";

import React, { useState, useEffect } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { FileText, Plus, FileSignature, Coffee, Plane, Wallet, Settings as SettingsIcon, Edit2, Trash2, Eye, CheckCircle2, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { db } from '@/lib/firebase';
import { collection, onSnapshot, query, orderBy } from 'firebase/firestore';

interface FormItem {
  id: string;
  title: string;
  doc_type: string;
  desc?: string;
  default_approval_line?: any[];
  fields?: any[];
  is_active?: boolean;
  iconName?: string;
}

const DEFAULT_FORMS: FormItem[] = [
  { id: 'leave', title: '휴가신청서', doc_type: '휴가신청서', desc: '연차, 반차, 특별휴가 등 근태 관련 신청 기안서', is_active: true },
  { id: 'expense', title: '지출결의서', doc_type: '지출결의서', desc: '개인경비, 법인카드 청구 및 품의서', is_active: true },
  { id: 'general', title: '일반기안서', doc_type: '기안서', desc: '자유 양식의 다목적 업무 상신서', is_active: true },
  { id: 'contract', title: '계약품의서', doc_type: '계약승인요청', desc: '외부 업체 계약 체결 전 사전 승인 요청', is_active: false }
];

export default function ApprovalFormManage() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  
  const [forms, setForms] = useState<FormItem[]>(DEFAULT_FORMS);
  const [loading, setLoading] = useState(false);
  const [previewForm, setPreviewForm] = useState<FormItem | null>(null);

  // 모달 상태
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showEditLineModal, setShowEditLineModal] = useState<FormItem | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 폼 입력 상태
  const [formTitle, setFormTitle] = useState('');
  const [docType, setDocType] = useState('기안서');
  const [formDesc, setFormDesc] = useState('');
  const [defaultLineText, setDefaultLineText] = useState('과장 -> 부장 -> 대표');

  // Firestore 실시간 바인딩
  useEffect(() => {
    if (!appUser?.company_code) return;
    setLoading(true);

    const q = query(collection(db, "Companies", appUser.company_code, "ApprovalForms"));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const dbForms: FormItem[] = snapshot.docs.map(docSnap => ({
        id: docSnap.id,
        ...docSnap.data()
      })) as FormItem[];

      if (dbForms.length > 0) {
        setForms(dbForms);
      } else {
        setForms(DEFAULT_FORMS);
      }
      setLoading(false);
    }, (error) => {
      console.error(error);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [appUser?.company_code]);

  // 새 양식 저장
  const handleCreateForm = async () => {
    if (!formTitle.trim()) {
      toast.error('양식 제목을 입력해주세요.');
      return;
    }
    setIsSubmitting(true);

    try {
      const defaultLine = defaultLineText.split('->').map((item, idx) => ({
        stepOrder: idx + 1,
        rank: item.trim(),
        role_title: item.trim()
      }));

      const res = await fetch('/api/approval/forms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'CREATE',
          payload: {
            title: formTitle,
            doc_type: docType,
            desc: formDesc || `${formTitle} 기본 결재 양식`,
            default_approval_line: defaultLine,
            is_active: true
          }
        })
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || '양식 생상 실패');

      toast.success('🎉 신규 결재 양식이 등록되었습니다!');
      setShowCreateModal(false);
      setFormTitle('');
      setFormDesc('');
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || '양식 등록 실패');
    } finally {
      setIsSubmitting(false);
    }
  };

  // 결재선 수정
  const handleUpdateApprovalLine = async () => {
    if (!showEditLineModal) return;
    setIsSubmitting(true);

    try {
      const defaultLine = defaultLineText.split('->').map((item, idx) => ({
        stepOrder: idx + 1,
        rank: item.trim(),
        role_title: item.trim()
      }));

      const res = await fetch('/api/approval/forms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'UPDATE',
          formId: showEditLineModal.id,
          payload: {
            default_approval_line: defaultLine
          }
        })
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || '결재선 수정 실패');

      toast.success('✅ 기본 결재선이 정상 업데이트되었습니다.');
      setShowEditLineModal(null);
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || '결재선 수정 중 오류 발생');
    } finally {
      setIsSubmitting(false);
    }
  };

  // 삭제
  const handleDeleteForm = async (formId: string) => {
    if (!confirm('이 결재 양식을 삭제하시겠습니까?')) return;

    try {
      const res = await fetch('/api/approval/forms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'DELETE',
          formId
        })
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || '삭제 실패');

      toast.success('양식이 삭제되었습니다.');
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || '삭제 실패');
    }
  };

  return (
    <div className="flex-1 min-w-0 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm flex flex-col h-fit">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-lg font-extrabold text-gray-900 dark:text-white flex items-center gap-2">
            <SettingsIcon className="w-5 h-5 text-indigo-500" />
            {t('결재 양식 템플릿 관리')}
          </h2>
          <p className="text-xs text-gray-500 mt-1">{t('회사에서 사용할 결재 양식을 켜고 끄거나 기본 결재선을 지정합니다.')}</p>
        </div>
        <button 
          onClick={() => setShowCreateModal(true)} 
          className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs transition flex items-center gap-1.5 shadow-sm cursor-pointer"
        >
          <Plus className="w-4 h-4" /> {t('새 양식 만들기')}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {forms.map(form => {
          const Icon = form.doc_type === '휴가신청서' ? Plane : form.doc_type === '지출결의서' ? Wallet : FileText;
          return (
            <div key={form.id} className="p-4 border border-gray-200 dark:border-neutral-800 rounded-xl hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors group bg-gray-50/40 dark:bg-neutral-950/40">
              <div className="flex justify-between items-start mb-3">
                <div className="p-2.5 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 rounded-lg">
                  <Icon className="w-5 h-5" />
                </div>
                <div className="flex items-center gap-2">
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${form.is_active !== false ? 'bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-400' : 'bg-gray-100 text-gray-500 dark:bg-neutral-800'}`}>
                    {form.is_active !== false ? t('사용 중') : t('비활성')}
                  </span>
                  {(form.id === 'leave' || form.id === 'expense' || form.id === 'general' || form.id === 'contract') ? (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400">
                      기본 제공 양식
                    </span>
                  ) : (
                    <button onClick={() => handleDeleteForm(form.id)} className="text-gray-400 hover:text-red-500 transition p-1 cursor-pointer" title="양식 삭제">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <h3 className="font-bold text-gray-900 dark:text-white mb-1">{t(form.title)}</h3>
              <p className="text-xs text-gray-500 line-clamp-2 min-h-[32px]">{t(form.desc || '')}</p>
              
              {form.default_approval_line && form.default_approval_line.length > 0 && (
                <div className="mt-2 text-[10px] text-indigo-600 dark:text-indigo-400 font-mono font-bold bg-indigo-50/50 dark:bg-indigo-950/30 p-1.5 rounded-md">
                  기본 결재선: {form.default_approval_line.map((s: any) => s.rank || s.role_title).join(' -> ')}
                </div>
              )}

              <div className="mt-4 pt-3 border-t border-gray-200/60 dark:border-neutral-800 flex justify-between">
                <button onClick={() => setPreviewForm(form)} className="text-xs font-bold text-gray-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition flex items-center gap-1 cursor-pointer">
                  <Eye className="w-3.5 h-3.5" /> {t('미리보기')}
                </button>
                <button onClick={() => {
                  setShowEditLineModal(form);
                  setDefaultLineText(form.default_approval_line?.map((s: any) => s.rank || s.role_title).join(' -> ') || '과장 -> 부장 -> 대표');
                }} className="text-xs font-bold text-gray-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition flex items-center gap-1 cursor-pointer">
                  <Edit2 className="w-3.5 h-3.5" /> {t('결재선 편집')}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* 미리보기 모달 */}
      {previewForm && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 animate-in fade-in">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-lg border border-gray-200 dark:border-neutral-800 overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b dark:border-neutral-850">
              <h3 className="font-extrabold text-base text-gray-900 dark:text-white">
                {t(previewForm.title)} {t('미리보기')}
              </h3>
              <button onClick={() => setPreviewForm(null)} className="text-gray-400 hover:text-gray-600 transition">
                <XCircle className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="p-3 bg-gray-50 dark:bg-neutral-950 rounded-xl border border-gray-150 dark:border-neutral-800 space-y-2">
                <div className="font-bold text-gray-700 dark:text-gray-300">문서 종류: <span className="text-indigo-600">{previewForm.doc_type}</span></div>
                <div className="font-bold text-gray-700 dark:text-gray-300">설명: {previewForm.desc}</div>
                {previewForm.default_approval_line && (
                  <div className="font-bold text-gray-700 dark:text-gray-300">기정 결재선: {previewForm.default_approval_line.map((s: any) => s.rank).join(' -> ')}</div>
                )}
              </div>
              <div className="h-32 bg-gray-50 dark:bg-neutral-950 rounded-xl border border-dashed border-gray-300 dark:border-neutral-700 flex flex-col items-center justify-center gap-2 text-gray-400 font-bold">
                <span>[기안 양식 입력 필드 영역]</span>
                <span className="text-[10px] font-normal text-gray-500">본 양식 선택 시 기안서 폼 템플릿이 자동으로 로드됩니다.</span>
              </div>
            </div>
            <div className="p-4 border-t dark:border-neutral-800 flex justify-end">
              <button onClick={() => setPreviewForm(null)} className="px-4 py-2 bg-gray-100 text-gray-700 dark:bg-neutral-800 dark:text-gray-300 rounded-lg text-xs font-bold">
                {t('닫기')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 새 양식 모달 */}
      {showCreateModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 animate-in fade-in">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-md border border-gray-200 dark:border-neutral-800 p-6 space-y-4">
            <h3 className="font-extrabold text-base text-gray-900 dark:text-white">✨ 신규 결재 양식 추가</h3>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-gray-700 dark:text-gray-300 block mb-1">양식 제목</label>
                <input 
                  type="text" 
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="예: 프로젝트 지출 품의서" 
                  className="w-full px-3 py-2 border rounded-xl dark:bg-neutral-950 dark:border-neutral-800 font-bold"
                />
              </div>
              <div>
                <label className="font-bold text-gray-700 dark:text-gray-300 block mb-1">문서 유형</label>
                <select 
                  value={docType}
                  onChange={(e) => setDocType(e.target.value)}
                  className="w-full px-3 py-2 border rounded-xl dark:bg-neutral-950 dark:border-neutral-800 font-bold"
                >
                  <option value="기안서">기안서</option>
                  <option value="지출결의서">지출결의서</option>
                  <option value="휴가신청서">휴가신청서</option>
                  <option value="계약승인요청">계약승인요청</option>
                  <option value="업무보고서">업무보고서</option>
                </select>
              </div>
              <div>
                <label className="font-bold text-gray-700 dark:text-gray-300 block mb-1">양식 설명</label>
                <input 
                  type="text" 
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  placeholder="양식 사용 용도 설명" 
                  className="w-full px-3 py-2 border rounded-xl dark:bg-neutral-950 dark:border-neutral-800 font-bold"
                />
              </div>
              <div>
                <label className="font-bold text-gray-700 dark:text-gray-300 block mb-1">기본 결재선 지정 (구분자: -&gt;)</label>
                <input 
                  type="text" 
                  value={defaultLineText}
                  onChange={(e) => setDefaultLineText(e.target.value)}
                  placeholder="예: 대리 -> 과장 -> 부장 -> 대표" 
                  className="w-full px-3 py-2 border rounded-xl dark:bg-neutral-950 dark:border-neutral-800 font-mono font-bold"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t dark:border-neutral-800">
              <button onClick={() => setShowCreateModal(false)} className="px-4 py-2 bg-gray-100 text-gray-600 rounded-xl text-xs font-bold">취소</button>
              <button onClick={handleCreateForm} disabled={isSubmitting} className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold">
                {isSubmitting ? '저장 중...' : '양식 저장'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 결재선 편집 모달 */}
      {showEditLineModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 animate-in fade-in">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-md border border-gray-200 dark:border-neutral-800 p-6 space-y-4">
            <h3 className="font-extrabold text-base text-gray-900 dark:text-white">✏️ 기본 결재선 편집 - {showEditLineModal.title}</h3>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-gray-700 dark:text-gray-300 block mb-1">기본 결재선 순서 (구분자: -&gt;)</label>
                <input 
                  type="text" 
                  value={defaultLineText}
                  onChange={(e) => setDefaultLineText(e.target.value)}
                  placeholder="예: 과장 -> 부장 -> 대표" 
                  className="w-full px-3 py-2 border rounded-xl dark:bg-neutral-950 dark:border-neutral-800 font-mono font-bold text-indigo-600"
                />
                <p className="text-[10px] text-gray-400 mt-1">지정한 직급 순서대로 결재 승인 라인이 자동 구성됩니다.</p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t dark:border-neutral-800">
              <button onClick={() => setShowEditLineModal(null)} className="px-4 py-2 bg-gray-100 text-gray-600 rounded-xl text-xs font-bold">취소</button>
              <button onClick={handleUpdateApprovalLine} disabled={isSubmitting} className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold">
                {isSubmitting ? '저장 중...' : '결재선 업데이트'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
