"use client";
import React, { useState, useEffect, Suspense } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/lib/firebase';
import { collection, query, where, orderBy, getDocs, addDoc, serverTimestamp, doc, updateDoc } from 'firebase/firestore';
import { Users, Plus, X, Clock, Calendar, DollarSign, CheckCircle2, FileText, Lock } from "lucide-react";
import { toast } from 'sonner';
import StaffManagement from '@/components/StaffManagement';
import { useSearchParams, useRouter } from 'next/navigation';

function HRContent() {
  const { appUser } = useAuth();
  const searchParams = useSearchParams();
  const router = useRouter();

  const hasCustomPermission = appUser?.role === 'master' || appUser?.role === 'admin' || appUser?.custom_permissions?.canViewHR !== false;

  // URL 쿼리에서 직접 읽어야 사이드바 클릭 시 탭이 반응함
  const tab = (searchParams.get('tab') as 'attendance' | 'payroll' | 'leave' | 'staff') || 'attendance';
  const switchTab = (t: string) => router.push(`/hr?tab=${t}`, { scroll: false });
  const [attendances, setAttendances] = useState<any[]>([]);
  const [payrolls, setPayrolls] = useState<any[]>([]);
  const [leaves, setLeaves] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showPayrollForm, setShowPayrollForm] = useState(false);
  const [showLeaveForm, setShowLeaveForm] = useState(false);
  const [payrollForm, setPayrollForm] = useState({ employee_name: '', base_salary: '', bonus: '', deduction: '', month: new Date().toISOString().slice(0, 7) });
  const [leaveForm, setLeaveForm] = useState({ employee_name: '', type: '연차', start_date: '', end_date: '', reason: '' });

  useEffect(() => { if (appUser?.company_code) { loadAll(); } }, [appUser]);

  const loadAll = async () => {
    setLoading(true);
    try {
      const cc = appUser!.company_code;
      const [attSnap, paySnap, leaveSnap] = await Promise.all([
        getDocs(collection(db, 'Companies', cc, 'Attendance')),
        getDocs(collection(db, 'Companies', cc, 'Payrolls')),
        getDocs(collection(db, 'Companies', cc, 'LeaveRequests')),
      ]);
      const sortDesc = (arr: any[]) => arr.sort((a, b) => (b.created_at?.toMillis?.() || 0) - (a.created_at?.toMillis?.() || 0));
      setAttendances(sortDesc(attSnap.docs.map(d => ({ id: d.id, ...d.data() }))));
      setPayrolls(sortDesc(paySnap.docs.map(d => ({ id: d.id, ...d.data() }))));
      setLeaves(sortDesc(leaveSnap.docs.map(d => ({ id: d.id, ...d.data() }))));
    } catch(e) { console.error(e); toast.error('데이터 로드 실패'); } finally { setLoading(false); }
  };

  const handleCheckIn = async () => {
    const cc = appUser!.company_code;
    const today = new Date().toISOString().split('T')[0];
    const existing = attendances.find(a => a.date === today && a.uid === appUser!.uid);
    if (existing?.check_in && !existing?.check_out) {
      await updateDoc(doc(db, 'Companies', cc, 'Attendance', existing.id), { check_out: new Date().toTimeString().slice(0, 5), updated_at: serverTimestamp() });
      toast.success('퇴근 처리 완료');
    } else if (!existing) {
      await addDoc(collection(db, 'Companies', cc, 'Attendance'), {
        uid: appUser!.uid,
        employee_name: appUser!.name || (appUser as any).user_name || '직원',
        date: today,
        check_in: new Date().toTimeString().slice(0, 5), check_out: null,
        created_at: serverTimestamp(),
      });
      toast.success('출근 처리 완료');
    } else {
      toast.info('오늘 출퇴근 기록이 이미 완료되었습니다.');
    }
    loadAll();
  };

  const handlePayroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payrollForm.employee_name || !payrollForm.base_salary) { toast.error('직원명과 기본급을 입력해주세요.'); return; }
    const cc = appUser!.company_code;
    const net = Number(payrollForm.base_salary) + Number(payrollForm.bonus || 0) - Number(payrollForm.deduction || 0);
    await addDoc(collection(db, 'Companies', cc, 'Payrolls'), {
      employee_name: payrollForm.employee_name,
      month: payrollForm.month,
      base_salary: Number(payrollForm.base_salary),
      bonus: Number(payrollForm.bonus || 0),
      deduction: Number(payrollForm.deduction || 0),
      net_pay: net,
      status: 'PENDING',
      created_at: serverTimestamp(),
      created_by: appUser!.uid,
    });
    toast.success('급여 명세서가 생성되었습니다.');
    setShowPayrollForm(false);
    setPayrollForm({ employee_name: '', base_salary: '', bonus: '', deduction: '', month: new Date().toISOString().slice(0, 7) });
    loadAll();
  };

  const handleLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveForm.employee_name || !leaveForm.start_date) { toast.error('신청자명과 시작일을 입력해주세요.'); return; }
    const cc = appUser!.company_code;
    await addDoc(collection(db, 'Companies', cc, 'LeaveRequests'), {
      employee_name: leaveForm.employee_name,
      uid: appUser!.uid,
      type: leaveForm.type,
      start_date: leaveForm.start_date,
      end_date: leaveForm.end_date || leaveForm.start_date,
      reason: leaveForm.reason,
      status: 'PENDING',
      created_at: serverTimestamp(),
    });
    toast.success('휴가 신청이 완료되었습니다.');
    setShowLeaveForm(false);
    setLeaveForm({ employee_name: '', type: '연차', start_date: '', end_date: '', reason: '' });
    loadAll();
  };

  const handleLeaveApprove = async (id: string, status: 'APPROVED' | 'REJECTED') => {
    const cc = appUser!.company_code;
    await updateDoc(doc(db, 'Companies', cc, 'LeaveRequests', id), { status, updated_at: serverTimestamp() });
    toast.success(status === 'APPROVED' ? '승인 완료' : '반려 완료');
    loadAll();
  };

  const todayAttendance = attendances.find(a => a.date === new Date().toISOString().split('T')[0] && a.uid === appUser!.uid);
  const isCheckedIn = todayAttendance?.check_in && !todayAttendance?.check_out;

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
    <SubscriptionGuard moduleId="hr">
      <div className="p-6 max-w-7xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold flex items-center gap-2 text-gray-900 dark:text-white">
            <Users className="text-indigo-500" /> 인사 & 급여 관리
          </h1>
          <div className="flex gap-2">
            {tab === 'attendance' && (
              <button onClick={handleCheckIn}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium ${isCheckedIn ? 'bg-orange-500 hover:bg-orange-600 text-white' : 'bg-green-500 hover:bg-green-600 text-white'}`}>
                <Clock className="w-4 h-4" /> {isCheckedIn ? '퇴근 처리' : '출근 처리'}
              </button>
            )}
            {tab === 'payroll' && <button onClick={() => setShowPayrollForm(true)} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium"><Plus className="w-4 h-4" />급여 등록</button>}
            {tab === 'leave' && <button onClick={() => setShowLeaveForm(true)} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium"><Plus className="w-4 h-4" />휴가 신청</button>}
          </div>
        </div>

        {/* 오늘 출근 상태 배너 */}
        <div className={`rounded-xl p-4 flex items-center gap-3 ${todayAttendance?.check_out ? 'bg-green-50 dark:bg-green-900/20 text-green-700' : isCheckedIn ? 'bg-yellow-50 dark:bg-yellow-900/20 text-yellow-700' : 'bg-gray-50 dark:bg-neutral-800 text-gray-500'}`}>
          <Clock className="w-5 h-5" />
          <span className="text-sm font-medium">
            {todayAttendance?.check_out ? `오늘 ${todayAttendance.check_in} 출근 · ${todayAttendance.check_out} 퇴근 완료` :
             isCheckedIn ? `오늘 ${todayAttendance.check_in} 출근 · 퇴근 전` : '오늘 아직 출근 기록이 없습니다.'}
          </span>
        </div>

        {/* 탭 */}
        <div className="flex gap-1 bg-gray-100 dark:bg-neutral-800 p-1 rounded-lg w-fit flex-wrap">
          {[{ key: 'attendance', label: '⏱ 근태 기록' }, { key: 'payroll', label: '💰 급여 명세' }, { key: 'leave', label: '🏖 휴가 관리' }, { key: 'staff', label: '👥 직원 관리' }].map(t => (
            <button key={t.key} onClick={() => switchTab(t.key as any)}
              className={`px-4 py-2 rounded-md text-sm font-medium transition ${tab === t.key ? 'bg-white dark:bg-neutral-900 shadow text-indigo-600' : 'text-gray-500'}`}>
              {t.label}
            </button>
          ))}
        </div>

        {/* 근태 */}
        {tab === 'attendance' && (
          <div className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 dark:bg-neutral-800 text-xs uppercase text-gray-500">
                <tr><th className="px-4 py-3 text-left">이름</th><th className="px-4 py-3 text-center">날짜</th><th className="px-4 py-3 text-center">출근</th><th className="px-4 py-3 text-center">퇴근</th><th className="px-4 py-3 text-center">상태</th></tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-neutral-800">
                {loading ? <tr><td colSpan={5} className="py-6 text-center text-gray-400">로딩 중...</td></tr> :
                  attendances.length === 0 ? <tr><td colSpan={5} className="py-6 text-center text-gray-400">출퇴근 기록이 없습니다.</td></tr> :
                  attendances.map(a => (
                    <tr key={a.id} className="hover:bg-gray-50 dark:hover:bg-neutral-800/50">
                      <td className="px-4 py-3 font-medium">{a.employee_name}</td>
                      <td className="px-4 py-3 text-center text-gray-500">{a.date}</td>
                      <td className="px-4 py-3 text-center text-green-600 font-medium">{a.check_in || '-'}</td>
                      <td className="px-4 py-3 text-center text-orange-500 font-medium">{a.check_out || '-'}</td>
                      <td className="px-4 py-3 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-xs ${a.check_out ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'}`}>{a.check_out ? '퇴근' : '출근중'}</span>
                      </td>
                    </tr>
                  ))
                }
              </tbody>
            </table>
          </div>
        )}

        {/* 급여 */}
        {tab === 'payroll' && (
          <div className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 dark:bg-neutral-800 text-xs uppercase text-gray-500">
                <tr><th className="px-4 py-3 text-left">이름</th><th className="px-4 py-3 text-center">귀속월</th><th className="px-4 py-3 text-right">기본급</th><th className="px-4 py-3 text-right">상여/공제</th><th className="px-4 py-3 text-right">실수령액</th><th className="px-4 py-3 text-center">상태</th></tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-neutral-800">
                {payrolls.length === 0 ? <tr><td colSpan={6} className="py-6 text-center text-gray-400">급여 기록이 없습니다.</td></tr> :
                  payrolls.map(p => (
                    <tr key={p.id} className="hover:bg-gray-50 dark:hover:bg-neutral-800/50">
                      <td className="px-4 py-3 font-medium">{p.employee_name}</td>
                      <td className="px-4 py-3 text-center text-gray-500">{p.month}</td>
                      <td className="px-4 py-3 text-right">{p.base_salary?.toLocaleString()}원</td>
                      <td className="px-4 py-3 text-right text-xs">
                        <span className="text-blue-600">+{p.bonus?.toLocaleString()}</span> / <span className="text-red-500">-{p.deduction?.toLocaleString()}</span>
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-indigo-600">{p.net_pay?.toLocaleString()}원</td>
                      <td className="px-4 py-3 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-xs ${p.status === 'PAID' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>{p.status === 'PAID' ? '지급완료' : '미지급'}</span>
                      </td>
                    </tr>
                  ))
                }
              </tbody>
            </table>
          </div>
        )}

        {/* 휴가 */}
        {tab === 'leave' && (
          <div className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 dark:bg-neutral-800 text-xs uppercase text-gray-500">
                <tr><th className="px-4 py-3 text-left">신청자</th><th className="px-4 py-3 text-center">구분</th><th className="px-4 py-3 text-center">기간</th><th className="px-4 py-3 text-left">사유</th><th className="px-4 py-3 text-center">상태</th><th className="px-4 py-3 text-center">처리</th></tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-neutral-800">
                {leaves.length === 0 ? <tr><td colSpan={6} className="py-6 text-center text-gray-400">휴가 신청 없음</td></tr> :
                  leaves.map(l => (
                    <tr key={l.id} className="hover:bg-gray-50 dark:hover:bg-neutral-800/50">
                      <td className="px-4 py-3 font-medium">{l.employee_name}</td>
                      <td className="px-4 py-3 text-center"><span className="px-2 py-0.5 bg-indigo-50 text-indigo-600 rounded text-xs">{l.type}</span></td>
                      <td className="px-4 py-3 text-center text-gray-500 text-xs">{l.start_date} ~ {l.end_date}</td>
                      <td className="px-4 py-3 text-gray-500 text-xs">{l.reason || '-'}</td>
                      <td className="px-4 py-3 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-xs ${l.status === 'APPROVED' ? 'bg-green-100 text-green-700' : l.status === 'REJECTED' ? 'bg-red-100 text-red-600' : 'bg-yellow-100 text-yellow-700'}`}>{l.status === 'APPROVED' ? '승인' : l.status === 'REJECTED' ? '반려' : '검토중'}</span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        {l.status === 'PENDING' && (appUser?.role === 'master' || appUser?.rank === '대표') && (
                          <div className="flex gap-1 justify-center">
                            <button onClick={() => handleLeaveApprove(l.id, 'APPROVED')} className="px-2 py-1 text-xs bg-green-500 hover:bg-green-600 text-white rounded">승인</button>
                            <button onClick={() => handleLeaveApprove(l.id, 'REJECTED')} className="px-2 py-1 text-xs bg-red-500 hover:bg-red-600 text-white rounded">반려</button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                }
              </tbody>
            </table>
          </div>
        )}

        {/* 급여 등록 모달 */}
        {showPayrollForm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-md border border-gray-200 dark:border-neutral-800">
              <div className="flex items-center justify-between p-5 border-b"><h2 className="font-bold">급여 명세 등록</h2><button onClick={() => setShowPayrollForm(false)}><X className="w-5 h-5 text-gray-400" /></button></div>
              <form onSubmit={handlePayroll} className="p-5 space-y-4">
                {[{ label: '직원명 *', key: 'employee_name', placeholder: '예: 홍길동', type: 'text' },
                  { label: '귀속 연월', key: 'month', placeholder: '', type: 'month' },
                  { label: '기본급 (원) *', key: 'base_salary', placeholder: '예: 3000000', type: 'number' },
                  { label: '상여금 (원)', key: 'bonus', placeholder: '예: 300000', type: 'number' },
                  { label: '공제액 (원)', key: 'deduction', placeholder: '예: 350000', type: 'number' },
                ].map(f => (
                  <div key={f.key}>
                    <label className="text-sm font-medium text-gray-700 dark:text-gray-300">{f.label}</label>
                    <input type={f.type} placeholder={f.placeholder} value={(payrollForm as any)[f.key]}
                      onChange={e => setPayrollForm(p => ({ ...p, [f.key]: e.target.value }))}
                      className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" />
                  </div>
                ))}
                {payrollForm.base_salary && (
                  <div className="bg-indigo-50 dark:bg-indigo-900/20 rounded-lg p-3 text-sm text-indigo-700">
                    예상 실수령액: <b>{(Number(payrollForm.base_salary) + Number(payrollForm.bonus || 0) - Number(payrollForm.deduction || 0)).toLocaleString()}원</b>
                  </div>
                )}
                <div className="flex gap-3">
                  <button type="button" onClick={() => setShowPayrollForm(false)} className="flex-1 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm">취소</button>
                  <button type="submit" className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium">등록</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* 휴가 신청 모달 */}
        {showLeaveForm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-md border border-gray-200 dark:border-neutral-800">
              <div className="flex items-center justify-between p-5 border-b"><h2 className="font-bold">휴가 신청</h2><button onClick={() => setShowLeaveForm(false)}><X className="w-5 h-5 text-gray-400" /></button></div>
              <form onSubmit={handleLeave} className="p-5 space-y-4">
                <div>
                  <label className="text-sm font-medium text-gray-700 dark:text-gray-300">신청자명 *</label>
                  <input required value={leaveForm.employee_name} onChange={e => setLeaveForm(f => ({ ...f, employee_name: e.target.value }))} className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" placeholder="본인 이름 입력" />
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-700 dark:text-gray-300">휴가 구분</label>
                  <select value={leaveForm.type} onChange={e => setLeaveForm(f => ({ ...f, type: e.target.value }))} className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-900">
                    {['연차', '반차(오전)', '반차(오후)', '병가', '경조사', '공가'].map(t => <option key={t}>{t}</option>)}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div><label className="text-sm font-medium text-gray-700 dark:text-gray-300">시작일 *</label><input required type="date" value={leaveForm.start_date} onChange={e => setLeaveForm(f => ({ ...f, start_date: e.target.value }))} className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" /></div>
                  <div><label className="text-sm font-medium text-gray-700 dark:text-gray-300">종료일</label><input type="date" value={leaveForm.end_date} onChange={e => setLeaveForm(f => ({ ...f, end_date: e.target.value }))} className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" /></div>
                </div>
                <div><label className="text-sm font-medium text-gray-700 dark:text-gray-300">사유</label><input value={leaveForm.reason} onChange={e => setLeaveForm(f => ({ ...f, reason: e.target.value }))} className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" placeholder="선택 입력" /></div>
                <div className="flex gap-3">
                  <button type="button" onClick={() => setShowLeaveForm(false)} className="flex-1 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm">취소</button>
                  <button type="submit" className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium">신청</button>
                </div>
              </form>
            </div>
          </div>
        )}
        {/* 직원 관리 */}
        {tab === 'staff' && (
          <div className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 p-2">
            <StaffManagement />
          </div>
        )}
      </div>
    </SubscriptionGuard>
  );
}

export default function HRModule() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">로딩 중...</div>}>
      <HRContent />
    </Suspense>
  );
}
