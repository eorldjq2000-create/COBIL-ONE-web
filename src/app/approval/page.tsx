"use client";
import React, { useState, useEffect, Suspense } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/lib/firebase';
import { collection, query, where, orderBy, getDocs, addDoc, updateDoc, doc, serverTimestamp } from 'firebase/firestore';
import { FileText, Plus, X, CheckCircle2, XCircle, Clock, ChevronRight, Send, Lock } from "lucide-react";
import { toast } from 'sonner';
import { useSearchParams, useRouter } from 'next/navigation';

const DOC_TYPES = ['업무보고서', '기안서', '휴가신청서', '계약승인요청', '기타'];

function ApprovalContent() {
  const { appUser } = useAuth();
  const searchParams = useSearchParams();
  const router = useRouter();
  const hasCustomPermission = appUser?.role === 'master' || appUser?.role === 'admin' || appUser?.custom_permissions?.canViewApproval !== false;
  
  const tab = (searchParams.get('tab') as 'mine' | 'pending') || 'mine';
  const switchTab = (t: string) => router.push(`/approval?tab=${t}`, { scroll: false });
  const [docs, setDocs] = useState<any[]>([]);
  const [pendingDocs, setPendingDocs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [selected, setSelected] = useState<any | null>(null);
  const [form, setForm] = useState({ doc_type: '기안서', title: '', content: '', amount: '', approver_name: '', leave_type: '연차', start_date: '', end_date: '', reason: '' });
  const [comment, setComment] = useState('');

  useEffect(() => { if (appUser?.company_code) loadAll(); }, [appUser]);

  const loadAll = async () => {
    setLoading(true);
    const cc = appUser!.company_code;
    try {
      // 결재 기안서와 휴가 신청서를 병렬로 조회
      const [snap, leaveSnap] = await Promise.all([
        getDocs(collection(db, 'Companies', cc, 'Approvals')),
        getDocs(collection(db, 'Companies', cc, 'LeaveRequests'))
      ]);

      const approvals = snap.docs.map(d => ({ id: d.id, _originalCollection: 'Approvals', ...d.data() })) as any[];
      const leaves = leaveSnap.docs.map(d => {
        const data = d.data();
        return {
          id: d.id,
          _originalCollection: 'LeaveRequests',
          doc_type: '휴가신청서',
          title: `${data.employee_name} 휴가 신청 (${data.type})`,
          requester_uid: data.uid,
          requester_name: data.employee_name,
          approver_name: '관리자',
          amount: null,
          content: `기간: ${data.start_date} ~ ${data.end_date}\n사유: ${data.reason}`,
          status: data.status,
          created_at: data.created_at,
          comments: data.comments || []
        };
      });

      const all = [...approvals, ...leaves];
      all.sort((a, b) => (b.created_at?.toMillis?.() || 0) - (a.created_at?.toMillis?.() || 0));
      setDocs(all.filter(d => d.requester_uid === appUser!.uid));
      setPendingDocs(all.filter(d => d.status === 'PENDING' && d.requester_uid !== appUser!.uid));
    } catch(e) { console.error(e); toast.error('데이터 로드 실패'); } finally { setLoading(false); }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cc = appUser!.company_code;

    if (form.doc_type === '휴가신청서') {
      if (!form.start_date || !form.end_date) { toast.error('휴가 시작일과 종료일을 입력해주세요.'); return; }
      await addDoc(collection(db, 'Companies', cc, 'LeaveRequests'), {
        employee_name: appUser!.user_name || (appUser as any).user_name || '기안자',
        uid: appUser!.uid,
        type: form.leave_type,
        start_date: form.start_date,
        end_date: form.end_date,
        reason: form.reason || '',
        status: 'PENDING',
        comments: [],
        created_at: serverTimestamp(),
      });
    } else {
      if (!form.title || !form.approver_name) { toast.error('제목과 결재자명을 입력해주세요.'); return; }
      await addDoc(collection(db, 'Companies', cc, 'Approvals'), {
        doc_type: form.doc_type,
        title: form.title,
        content: form.content,
        amount: form.amount ? Number(form.amount) : null,
        approver_name: form.approver_name,
        requester_uid: appUser!.uid,
        requester_name: appUser!.user_name || (appUser as any).user_name || '기안자',
        status: 'PENDING',
        comments: [],
        created_at: serverTimestamp(),
      });
    }

    toast.success('결재 요청이 제출되었습니다.');
    setShowForm(false);
    setForm({ doc_type: '기안서', title: '', content: '', amount: '', approver_name: '', leave_type: '연차', start_date: '', end_date: '', reason: '' });
    loadAll();
  };

  const handleApprove = async (id: string, action: 'APPROVED' | 'REJECTED') => {
    const cc = appUser!.company_code;
    const newComment = { author: appUser!.user_name || (appUser as any).user_name || '결재자', text: comment || (action === 'APPROVED' ? '승인합니다.' : '반려합니다.'), action, time: new Date().toISOString() };
    const d = pendingDocs.find(d => d.id === id);
    if (!d) return;
    const collectionName = d._originalCollection || 'Approvals';

    await updateDoc(doc(db, 'Companies', cc, collectionName, id), {
      status: action,
      comments: [...(d.comments || []), newComment],
      updated_at: serverTimestamp(),
    });
    toast.success(action === 'APPROVED' ? '✅ 승인 완료' : '❌ 반려 완료');
    setSelected(null);
    setComment('');
    loadAll();
  };

  const STATUS_CONF: Record<string, { label: string; color: string; icon: any }> = {
    PENDING:  { label: '결재중',   color: 'bg-yellow-100 text-yellow-700', icon: Clock },
    APPROVED: { label: '승인완료', color: 'bg-green-100 text-green-700',  icon: CheckCircle2 },
    REJECTED: { label: '반려',    color: 'bg-red-100 text-red-600',      icon: XCircle },
  };

  const renderTable = (list: any[]) => (
    <div className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 overflow-hidden">
      <table className="w-full text-sm">
        <thead className="bg-gray-50 dark:bg-neutral-800 text-xs uppercase text-gray-500">
          <tr>
            <th className="px-4 py-3 text-left">구분</th>
            <th className="px-4 py-3 text-left">제목</th>
            <th className="px-4 py-3 text-center">기안자</th>
            <th className="px-4 py-3 text-center">결재자</th>
            <th className="px-4 py-3 text-right">금액</th>
            <th className="px-4 py-3 text-center">상태</th>
            <th className="px-4 py-3 text-center">상세</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 dark:divide-neutral-800">
          {loading ? <tr><td colSpan={7} className="py-8 text-center text-gray-400">로딩 중...</td></tr> :
            list.length === 0 ? <tr><td colSpan={7} className="py-8 text-center text-gray-400">결재 문서가 없습니다.</td></tr> :
            list.map(item => {
              const st = STATUS_CONF[item.status] || STATUS_CONF.PENDING;
              return (
                <tr key={item.id} className="hover:bg-gray-50 dark:hover:bg-neutral-800/50 cursor-pointer" onClick={() => setSelected(item)}>
                  <td className="px-4 py-3"><span className="px-2 py-0.5 bg-indigo-50 text-indigo-600 rounded text-xs">{item.doc_type}</span></td>
                  <td className="px-4 py-3 font-medium text-gray-900 dark:text-white">{item.title}</td>
                  <td className="px-4 py-3 text-center text-gray-500">{item.requester_name}</td>
                  <td className="px-4 py-3 text-center text-gray-500">{item.approver_name}</td>
                  <td className="px-4 py-3 text-right text-gray-600">{item.amount ? `${item.amount.toLocaleString()}원` : '-'}</td>
                  <td className="px-4 py-3 text-center"><span className={`px-2.5 py-1 rounded-full text-xs font-medium ${st.color}`}>{st.label}</span></td>
                  <td className="px-4 py-3 text-center"><ChevronRight className="w-4 h-4 text-gray-400 mx-auto" /></td>
                </tr>
              );
            })
          }
        </tbody>
      </table>
    </div>
  );

  if (appUser && !hasCustomPermission) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] p-8 text-center bg-gray-50 dark:bg-neutral-900 rounded-xl m-4">
        <Lock className="w-16 h-16 text-neutral-300 dark:text-neutral-700 mb-4" />
        <h2 className="text-xl font-bold text-neutral-800 dark:text-white mb-2">접근 권한이 없습니다</h2>
        <p className="text-neutral-500 dark:text-neutral-400">
          이 메뉴를 열람할 권한이 부여되지 않았습니다.<br/>
          최고관리자 또는 부서장에게 권한 설정을 요청하세요.
        </p>
      </div>
    );
  }

  return (
    <SubscriptionGuard moduleId="approval">
      <div className="p-6 max-w-7xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold flex items-center gap-2 text-gray-900 dark:text-white">
            <FileText className="text-indigo-500" /> 다목적 전자결재
          </h1>
          <button onClick={() => setShowForm(true)} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium">
            <Plus className="w-4 h-4" /> 결재 기안
          </button>
        </div>

        {/* 탭 */}
        <div className="flex gap-1 bg-gray-100 dark:bg-neutral-800 p-1 rounded-lg w-fit">
          <button onClick={() => switchTab('mine')} className={`px-4 py-2 rounded-md text-sm font-medium transition ${tab === 'mine' ? 'bg-white dark:bg-neutral-900 shadow text-indigo-600' : 'text-gray-500'}`}>📄 내 결재 문서</button>
          <button onClick={() => switchTab('pending')} className={`px-4 py-2 rounded-md text-sm font-medium transition flex items-center gap-1 ${tab === 'pending' ? 'bg-white dark:bg-neutral-900 shadow text-indigo-600' : 'text-gray-500'}`}>
            ✍️ 결재 대기함 {pendingDocs.length > 0 && <span className="ml-1 px-1.5 py-0.5 bg-red-500 text-white rounded-full text-xs">{pendingDocs.length}</span>}
          </button>
        </div>

        {tab === 'mine' ? renderTable(docs) : renderTable(pendingDocs)}

        {/* 상세 뷰 + 결재 처리 */}
        {selected && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto border border-gray-200 dark:border-neutral-800">
              <div className="flex items-center justify-between p-5 border-b dark:border-neutral-800">
                <div>
                  <span className="px-2 py-0.5 bg-indigo-50 text-indigo-600 rounded text-xs mr-2">{selected.doc_type}</span>
                  <span className="font-bold text-lg">{selected.title}</span>
                </div>
                <button onClick={() => setSelected(null)}><X className="w-5 h-5 text-gray-400" /></button>
              </div>
              <div className="p-5 space-y-4">
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div className="bg-gray-50 dark:bg-neutral-800 rounded-lg p-3"><p className="text-xs text-gray-400">기안자</p><p className="font-medium">{selected.requester_name}</p></div>
                  <div className="bg-gray-50 dark:bg-neutral-800 rounded-lg p-3"><p className="text-xs text-gray-400">결재자</p><p className="font-medium">{selected.approver_name}</p></div>
                  {selected.amount && <div className="bg-gray-50 dark:bg-neutral-800 rounded-lg p-3"><p className="text-xs text-gray-400">금액</p><p className="font-bold text-indigo-600">{selected.amount.toLocaleString()}원</p></div>}
                  <div className="bg-gray-50 dark:bg-neutral-800 rounded-lg p-3"><p className="text-xs text-gray-400">상태</p><span className={`px-2 py-0.5 rounded-full text-xs ${STATUS_CONF[selected.status]?.color}`}>{STATUS_CONF[selected.status]?.label}</span></div>
                </div>
                {selected.content && (
                  <div className="border border-gray-200 dark:border-neutral-700 rounded-lg p-4">
                    <p className="text-xs font-semibold text-gray-400 mb-2">내용</p>
                    <p className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-wrap">{selected.content}</p>
                  </div>
                )}
                {/* 결재 이력 */}
                {selected.comments?.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-gray-400 mb-2">결재 이력</p>
                    <div className="space-y-2">
                      {selected.comments.map((c: any, i: number) => (
                        <div key={i} className={`flex items-start gap-3 p-3 rounded-lg ${c.action === 'APPROVED' ? 'bg-green-50 dark:bg-green-900/20' : 'bg-red-50 dark:bg-red-900/20'}`}>
                          {c.action === 'APPROVED' ? <CheckCircle2 className="w-4 h-4 text-green-500 mt-0.5 shrink-0" /> : <XCircle className="w-4 h-4 text-red-500 mt-0.5 shrink-0" />}
                          <div><p className="text-sm font-medium">{c.author}</p><p className="text-xs text-gray-500">{c.text}</p></div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {/* 결재 처리 버튼 (PENDING 상태, 내가 기안자 아닌 경우) */}
                {selected.status === 'PENDING' && selected.requester_uid !== appUser!.uid && (
                  <div className="border-t dark:border-neutral-800 pt-4 space-y-3">
                    <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">결재 의견 (선택)</p>
                    <textarea rows={2} value={comment} onChange={e => setComment(e.target.value)} placeholder="결재 의견을 입력하세요..." className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent resize-none" />
                    <div className="flex gap-3">
                      <button onClick={() => handleApprove(selected.id, 'REJECTED')} className="flex-1 py-2 bg-red-500 hover:bg-red-600 text-white rounded-lg text-sm font-medium flex items-center justify-center gap-2"><XCircle className="w-4 h-4" />반려</button>
                      <button onClick={() => handleApprove(selected.id, 'APPROVED')} className="flex-1 py-2 bg-green-500 hover:bg-green-600 text-white rounded-lg text-sm font-medium flex items-center justify-center gap-2"><CheckCircle2 className="w-4 h-4" />승인</button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* 기안 작성 모달 */}
        {showForm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto border border-gray-200 dark:border-neutral-800">
              <div className="flex items-center justify-between p-5 border-b dark:border-neutral-800"><h2 className="font-bold text-lg">결재 기안 작성</h2><button onClick={() => setShowForm(false)}><X className="w-5 h-5 text-gray-400" /></button></div>
              <form onSubmit={handleSubmit} className="p-5 space-y-4">
                <div>
                  <label className="text-sm font-medium text-gray-700 dark:text-gray-300">문서 종류</label>
                  <select value={form.doc_type} onChange={e => setForm(f => ({ ...f, doc_type: e.target.value }))} className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-900">
                    {DOC_TYPES.map(t => <option key={t}>{t}</option>)}
                  </select>
                </div>
                {form.doc_type === '휴가신청서' ? (
                  <>
                    <div>
                      <label className="text-sm font-medium text-gray-700 dark:text-gray-300">휴가 종류</label>
                      <select value={form.leave_type} onChange={e => setForm(f => ({ ...f, leave_type: e.target.value }))} className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-900">
                        <option>연차</option><option>오전반차</option><option>오후반차</option><option>병가</option><option>경조휴가</option><option>기타</option>
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="text-sm font-medium text-gray-700 dark:text-gray-300">시작일 *</label>
                        <input type="date" required value={form.start_date} onChange={e => setForm(f => ({ ...f, start_date: e.target.value }))} className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" />
                      </div>
                      <div>
                        <label className="text-sm font-medium text-gray-700 dark:text-gray-300">종료일 *</label>
                        <input type="date" required value={form.end_date} onChange={e => setForm(f => ({ ...f, end_date: e.target.value }))} className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" />
                      </div>
                    </div>
                    <div>
                      <label className="text-sm font-medium text-gray-700 dark:text-gray-300">결재자명 (관리자) *</label>
                      <input required value={form.approver_name} onChange={e => setForm(f => ({ ...f, approver_name: e.target.value }))} className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" placeholder="예: 김대표" />
                    </div>
                    <div>
                      <label className="text-sm font-medium text-gray-700 dark:text-gray-300">사유 (선택)</label>
                      <textarea rows={3} value={form.reason} onChange={e => setForm(f => ({ ...f, reason: e.target.value }))} className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent resize-none" placeholder="휴가 사유를 간단히 적어주세요." />
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <label className="text-sm font-medium text-gray-700 dark:text-gray-300">제목 *</label>
                      <input required value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" placeholder="예: 2026년 7월 사무용품 구매 품의" />
                    </div>
                    <div>
                      <label className="text-sm font-medium text-gray-700 dark:text-gray-300">결재자명 *</label>
                      <input required value={form.approver_name} onChange={e => setForm(f => ({ ...f, approver_name: e.target.value }))} className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" placeholder="예: 김대표" />
                    </div>
                    <div>
                      <label className="text-sm font-medium text-gray-700 dark:text-gray-300">금액 (원, 선택)</label>
                      <input type="number" value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" placeholder="해당 시 입력" />
                    </div>
                    <div>
                      <label className="text-sm font-medium text-gray-700 dark:text-gray-300">내용 / 사유</label>
                      <textarea rows={4} value={form.content} onChange={e => setForm(f => ({ ...f, content: e.target.value }))} className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent resize-none" placeholder="기안 내용을 상세히 입력해 주세요." />
                    </div>
                  </>
                )}
                <div className="flex gap-3 pt-2">
                  <button type="button" onClick={() => setShowForm(false)} className="flex-1 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm">취소</button>
                  <button type="submit" className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium flex items-center justify-center gap-2"><Send className="w-4 h-4" />결재 요청</button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </SubscriptionGuard>
  );
}

export default function ApprovalModule() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">로딩 중...</div>}>
      <ApprovalContent />
    </Suspense>
  );
}
