"use client";
import React, { useState, useEffect, useCallback, Suspense, useRef } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/lib/firebase';
import { collection, query, where, getDocs, addDoc, updateDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth } from '@/lib/firebase';
import { Users, Plus, X, Clock, Building2, ChevronDown, ChevronUp, Lock, ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from 'sonner';
import StaffManagement from '@/components/StaffManagement';
import PayrollSettingsModal, { PayrollSettings, defaultPayrollSettings } from '@/components/PayrollSettingsModal';
import PayStubViewer from '@/components/PayStubViewer';
import { getDoc } from 'firebase/firestore';
import { useSearchParams, useRouter } from 'next/navigation';
import { useLanguage } from "@/contexts/LanguageContext";

const DEFAULT_BRANCH = '본사';

function HRContent() {
    const { t } = useLanguage();
  const { appUser, currentViewBranchId, setCurrentViewBranchId } = useAuth();
  const searchParams = useSearchParams();
  const router = useRouter();

  const hasCustomPermission = appUser?.role === 'master' || appUser?.role === 'admin' || appUser?.custom_permissions?.canViewHR !== false;

  const tab = (searchParams.get('tab') as 'attendance' | 'payroll' | 'leave' | 'staff') || 'attendance';
  const switchTab = (tab: string) => router.push(`/hr?tab=${t}`, { scroll: false });

  const [attendances, setAttendances] = useState<any[]>([]);
  const [allStaff, setAllStaff] = useState<any[]>([]);
  const [payrolls, setPayrolls] = useState<any[]>([]);
  const [leaves, setLeaves] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const todayKST = new Date(new Date().getTime() + 9 * 60 * 60 * 1000).toISOString().split('T')[0];
  const [attendanceFilterDate, setAttendanceFilterDate] = useState(todayKST);
  const [showPayrollForm, setShowPayrollForm] = useState(false);
  const [showLeaveForm, setShowLeaveForm] = useState(false);
  const [showPayrollSettings, setShowPayrollSettings] = useState(false);
  const [showPayStubViewer, setShowPayStubViewer] = useState(false);
  const [selectedPayroll, setSelectedPayroll] = useState<any>(null);
  const [payrollSettings, setPayrollSettings] = useState<PayrollSettings>(defaultPayrollSettings);
  const [payrollForm, setPayrollForm] = useState({ employee_uid: '', employee_name: '', base_salary: '', bonus: '', deduction: '', month: new Date().toISOString().slice(0, 7), memo: '' });
  const [leaveMonth, setLeaveMonth] = useState(new Date().toISOString().slice(0, 7));
  const [leaveForm, setLeaveForm] = useState({ employee_name: '', type: '연차', start_date: '', end_date: '', reason: '' });
  const [payrollFilterMonth, setPayrollFilterMonth] = useState(new Date().toISOString().slice(0, 7));
  const [payday, setPayday] = useState('');
  const branchFilter = currentViewBranchId || '';
  const setBranchFilter = (val: string) => setCurrentViewBranchId(val || null);
  const [uniqueBranches, setUniqueBranches] = useState<string[]>([]);
  // 지점별 섹션 펼침/접힘
  const [expandedBranches, setExpandedBranches] = useState<Record<string, boolean>>({});
  // 타임라인 가로 드래그 상태 (ref 방식, 클로저 스테일 방지)

  const canViewAllPayroll = appUser?.role === 'master' || appUser?.rank === '대표' || appUser?.custom_permissions?.canViewAllPayroll;
  const isDirectorOrAbove = appUser?.role === 'master' || appUser?.rank === '대표' || appUser?.rank === '이사';
  const myBranch = (appUser as any)?.branch || DEFAULT_BRANCH;
  // 이사/대표는 선택한 지점 or 전체, 그 외는 본인 지점만
  const effectiveBranchFilter = isDirectorOrAbove ? branchFilter : myBranch;

  // Load Settings
  useEffect(() => {
    if (!appUser?.company_code) return;
    const loadSettings = async () => {
      try {
        const d = await getDoc(doc(db, 'Companies', appUser.company_code, 'Settings', 'Payroll'));
        if (d.exists()) {
          setPayrollSettings({ ...defaultPayrollSettings, ...d.data() });
        }
      } catch (e) {}
    };
    loadSettings();
  }, [appUser?.company_code]);

  const loadAll = useCallback(async () => {
    if (!appUser?.company_code) return;
    setLoading(true);
    try {
      const cc = appUser.company_code;
      const firstDay = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0];
      const [attSnap, paySnap, leaveSnap] = await Promise.all([
        getDocs(query(collection(db, 'Companies', cc, 'Attendance'), where('date', '>=', firstDay))),
        getDocs(collection(db, 'Companies', cc, 'Payrolls')),
        getDocs(collection(db, 'Companies', cc, 'LeaveRequests'))
      ]);

      let hrSettingsData: any = {};
      let usersData: any[] = [];
      try {
        const token = await auth.currentUser?.getIdToken();
        const res = await fetch("/api/companies/branches", { headers: { "Authorization": `Bearer ${token}` } });
        if (res.ok) {
          const data = await res.json();
          hrSettingsData = { branches: data.branches, branch_codes: data.branch_codes, payday: data.payday || '' };
          usersData = data.staff || [];
        }
      } catch (err) {
        console.error("API Fetch error:", err);
      }

      const bMap: Record<string, string> = {};
      const rMap: Record<string, string> = {};
      const wMap: Record<string, string> = {}; // 근무형태 매핑
      const branches = new Set<string>();
      branches.add(DEFAULT_BRANCH); // 본사는 항상 포함

      if (hrSettingsData.branches) {
        hrSettingsData.branches.forEach((b: string) => branches.add(b));
      }

      usersData.forEach(u => {
        const uBranch = u.branch || DEFAULT_BRANCH;
        bMap[u.uid] = uBranch;
        bMap[u.user_name] = uBranch;
        branches.add(uBranch);
        const rank = u.rank || (u.role === 'master' ? '대표' : '사원');
        rMap[u.uid] = rank;
        rMap[u.user_name] = rank;
        const workType = u.work_type || '근무자';
        wMap[u.uid] = workType;
        wMap[u.user_name] = workType;
      });

      const allBranches = Array.from(branches);
      setUniqueBranches(allBranches);
      // 모든 지점 기본 펼침 상태로 초기화
      setExpandedBranches(prev => {
        const next = { ...prev };
        allBranches.forEach(b => { if (next[b] === undefined) next[b] = true; });
        return next;
      });

      const attachBranch = (d: any) => ({
        ...d,
        branch: bMap[d.uid] || bMap[d.employee_name] || bMap[d.user_name] || DEFAULT_BRANCH,
        rank: rMap[d.uid] || rMap[d.employee_name] || rMap[d.user_name] || '사원',
        work_type: wMap[d.uid] || wMap[d.employee_name] || wMap[d.user_name] || '근무자'
      });
      const sortDesc = (arr: any[]) => arr.sort((a, b) => (b.created_at?.toMillis?.() || 0) - (a.created_at?.toMillis?.() || 0));

      setAttendances(sortDesc(attSnap.docs.map(d => attachBranch({ id: d.id, ...d.data() }))));
      
      const mappedStaff = usersData.map(attachBranch);
      setAllStaff(mappedStaff);

      const allPayrolls = paySnap.docs.map(d => attachBranch({ id: d.id, ...d.data() }));
      setPayrolls(sortDesc(canViewAllPayroll ? allPayrolls : allPayrolls.filter(p => p.employee_name === appUser?.user_name)));

      setLeaves(sortDesc(leaveSnap.docs.map(d => attachBranch({ id: d.id, ...d.data() }))));

      if (hrSettingsData.payday) setPayday(hrSettingsData.payday);
    } catch (e) {
      console.error(e);
      toast.error('데이터 로드 실패');
    } finally {
      setLoading(false);
    }
  }, [appUser, canViewAllPayroll]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const toggleBranch = (branch: string) => setExpandedBranches(prev => ({ ...prev, [branch]: prev[branch] !== false ? false : true }));

  const handleCheckIn = async () => {
    const cc = appUser!.company_code;
    const now = new Date();
    // UTC 시간에 9시간을 더하여 KST 기준의 객체 생성
    const kst = new Date(now.getTime() + (9 * 60 * 60 * 1000));
    const today = kst.toISOString().split('T')[0];
    const currentTime = kst.toISOString().split('T')[1].slice(0, 5); // KST HH:mm

    // 미퇴근 기록(check_out이 null) 중 내 것 찾기 (날짜 무관하게 찾아서 전일 야간근무 퇴근 가능하게 함)
    const existing = attendances.find(a => a.uid === appUser!.uid && !a.check_out);
    
    if (existing) {
      if (!window.confirm('퇴근 처리하시겠습니까?')) return;
      await updateDoc(doc(db, 'Companies', cc, 'Attendance', existing.id), { check_out: currentTime, updated_at: serverTimestamp() });
      toast.success('퇴근 처리 완료');
    } else {
      if (!window.confirm('출근 처리하시겠습니까?')) return;
      await addDoc(collection(db, 'Companies', cc, 'Attendance'), {
        uid: appUser!.uid,
        employee_name: appUser!.user_name || (appUser as any).user_name || '직원',
        date: today, check_in: currentTime, check_out: null,
        created_at: serverTimestamp(),
      });
      toast.success('출근 처리 완료');
    }
    loadAll();
  };

  const calculateDeduction = (base: number, bonus: number) => {
    const total = base + bonus;
    const pension = Math.floor(total * (payrollSettings.nationalPension / 100) / 10) * 10;
    const health = Math.floor(total * (payrollSettings.healthInsurance / 100) / 10) * 10;
    const longTermCare = Math.floor(health * (payrollSettings.longTermCare / 100) / 10) * 10;
    const employment = Math.floor(total * (payrollSettings.employmentInsurance / 100) / 10) * 10;
    const incomeTax = Math.floor(total * (payrollSettings.incomeTaxRate / 100) / 10) * 10;
    const localTax = Math.floor(incomeTax * (payrollSettings.localTaxRate / 100) / 10) * 10;
    return pension + health + longTermCare + employment + incomeTax + localTax;
  };

  const handlePayroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payrollForm.employee_name || !payrollForm.base_salary) { toast.error('직원명과 기본급을 입력해주세요.'); return; }
    const cc = appUser!.company_code;
    const net = Number(payrollForm.base_salary) + Number(payrollForm.bonus || 0) - Number(payrollForm.deduction || 0);
    await addDoc(collection(db, 'Companies', cc, 'Payrolls'), {
      employee_uid: payrollForm.employee_uid, employee_name: payrollForm.employee_name, month: payrollForm.month,
      base_salary: Number(payrollForm.base_salary), bonus: Number(payrollForm.bonus || 0),
      deduction: Number(payrollForm.deduction || 0), net_pay: net,
      memo: payrollForm.memo || '', status: 'PENDING', created_at: serverTimestamp(), created_by: appUser!.uid,
    });
    toast.success('급여 명세서가 생성되었습니다.');
    setShowPayrollForm(false);
    setPayrollForm({ employee_uid: '', employee_name: '', base_salary: '', bonus: '', deduction: '', month: new Date().toISOString().slice(0, 7), memo: '' });
    loadAll();
  };

  const handleTogglePaid = async (id: string, currentStatus: string) => {
    if (!canViewAllPayroll) { toast.error('권한이 없습니다.'); return; }
    const cc = appUser!.company_code;
    const newStatus = currentStatus === 'PAID' ? 'PENDING' : 'PAID';
    await updateDoc(doc(db, 'Companies', cc, 'Payrolls', id), { status: newStatus, updated_at: serverTimestamp() });
    toast.success(`급여 지급 상태가 [${newStatus === 'PAID' ? '지급완료' : '미지급'}]로 변경되었습니다.`);
    loadAll();
  };

  const handleSavePayday = async (e: React.FocusEvent<HTMLInputElement>) => {
    if (!canViewAllPayroll) return;
    const cc = appUser!.company_code;
    await setDoc(doc(db, 'Companies', cc, 'Settings', 'HR'), { payday: e.target.value }, { merge: true });
    toast.success('급여일 알람이 설정되었습니다.');
  };

  const handleLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveForm.employee_name || !leaveForm.start_date) { toast.error('신청자명과 시작일을 입력해주세요.'); return; }
    const cc = appUser!.company_code;
    await addDoc(collection(db, 'Companies', cc, 'LeaveRequests'), {
      employee_name: leaveForm.employee_name, uid: appUser!.uid,
      type: leaveForm.type, start_date: leaveForm.start_date,
      end_date: leaveForm.end_date || leaveForm.start_date,
      reason: leaveForm.reason, status: 'PENDING', created_at: serverTimestamp(),
    });
    toast.success('휴가 신청이 완료되었습니다.');
    setShowLeaveForm(false);
    setLeaveForm({ employee_name: '', type: '연차', start_date: '', end_date: '', reason: '' });
    loadAll();
  };

  const todayAttendance = attendances.find(a => {
    const now = new Date();
    const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
    return a.date === kst.toISOString().split('T')[0] && a.uid === appUser?.uid;
  });
  const isCheckedIn = todayAttendance?.check_in && !todayAttendance?.check_out;

  if (appUser && !hasCustomPermission) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] p-8 text-center bg-gray-50 dark:bg-neutral-900 rounded-xl m-4">
        <Lock className="w-16 h-16 text-neutral-300 dark:text-neutral-700 mb-4" />
        <h2 className="text-xl font-bold text-neutral-800 dark:text-white mb-2">{t('접근 권한이 없습니다')}</h2>
        <p className="text-neutral-500 dark:text-neutral-400">
          {t('이 메뉴를 열람할 권한이 부여되지 않았습니다.')}<br />{t('최고관리자 또는 부서장에게 권한 설정을 요청하세요.')}</p>
      </div>
    );
  }

  // 표시할 지점 목록 결정
  const visibleBranches = effectiveBranchFilter
    ? [effectiveBranchFilter]
    : uniqueBranches;

  // 지점별 섹션 헤더 공통 컴포넌트
  const BranchSection = ({ branch, count, children }: { branch: string, count: number, children: React.ReactNode }) => {
      const { t } = useLanguage();
    const isExpanded = expandedBranches[branch] !== false;
    return (
      <div className="border border-gray-200 dark:border-neutral-800 rounded-xl overflow-hidden">
        <button
          onClick={() => toggleBranch(branch)}
          className="w-full flex items-center justify-between p-4 bg-gray-50 dark:bg-neutral-950 hover:bg-gray-100 dark:hover:bg-neutral-900 transition-colors"
        >
          <div className="flex items-center gap-3">
            <Building2 className="w-4 h-4 text-indigo-500" />
            <span className="font-bold text-gray-800 dark:text-gray-100">{branch}</span>
            <span className="px-2 py-0.5 bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 text-xs font-semibold rounded-full">{count}{t('건')}</span>
          </div>
          {isExpanded ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
        </button>
        {isExpanded && <div>{children}</div>}
      </div>
    );
  };

  // ── 근태 탭 렌더 ──
  const renderAttendance = () => {
    const dateAttendances = attendanceFilterDate 
      ? attendances.filter(a => a.date === attendanceFilterDate)
      : attendances;

    const changeDateByDays = (days: number) => {
      if (!attendanceFilterDate) return;
      const d = new Date(attendanceFilterDate);
      d.setDate(d.getDate() + days);
      setAttendanceFilterDate(d.toISOString().split('T')[0]);
    };
    
    const goToToday = () => {
      const now = new Date();
      const nowKST = new Date(now.getTime() + (9 * 60 * 60 * 1000));
      setAttendanceFilterDate(nowKST.toISOString().split('T')[0]);
    };

    // 타임라인 오른쪽 영역 드래그 스크롤 핸들러 (ref 방식 - 클로저 stale 없음)
    const handleTimelineDragStart = (e: React.MouseEvent | React.TouchEvent) => {
      const target = e.currentTarget as HTMLDivElement;
      target.dataset.isDragging = 'true';
      const pageX = 'touches' in e ? e.touches[0].pageX : (e as React.MouseEvent).pageX;
      target.dataset.startX = pageX.toString();
      target.dataset.scrollLeft = target.scrollLeft.toString();
    };
    const handleTimelineDragEnd = (e: React.MouseEvent | React.TouchEvent) => { 
      const target = e.currentTarget as HTMLDivElement;
      target.dataset.isDragging = 'false'; 
    };
    const handleTimelineDragMove = (e: React.MouseEvent | React.TouchEvent) => {
      const target = e.currentTarget as HTMLDivElement;
      if (target.dataset.isDragging !== 'true') return;
      const pageX = 'touches' in e ? e.touches[0].pageX : (e as React.MouseEvent).pageX;
      const startX = parseFloat(target.dataset.startX || '0');
      const scrollLeft = parseFloat(target.dataset.scrollLeft || '0');
      const walk = (startX - pageX) * 1.2;
      target.scrollLeft = scrollLeft + walk;
    };

    return (
      <div className="space-y-4">
        <div className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 p-4 flex flex-wrap items-center shadow-sm">
          
          {/* 좌측: 지점 필터 */}
          <div className="flex-1">
            {isDirectorOrAbove && uniqueBranches.length > 1 && (
              <select value={branchFilter} onChange={e => setBranchFilter(e.target.value)} className="px-3 py-1.5 border border-gray-300 dark:border-neutral-700 rounded-md text-sm bg-transparent font-medium">
                <option value="">{t('전 지점 통합 (부서별)')}</option>
                {uniqueBranches.map(b => <option key={b} value={b}>{b}</option>)}
              </select>
            )}
          </div>
          
          {/* 중앙: 날짜 이동 컨트롤러 */}
          <div className="flex-1 flex justify-center">
            <div className="flex items-center bg-gray-50 dark:bg-neutral-800/50 rounded-lg p-1 border border-gray-200 dark:border-neutral-700 shadow-inner">
              <button 
                type="button"
                onClick={() => changeDateByDays(-1)}
                className="p-1.5 rounded hover:bg-white dark:hover:bg-neutral-700 hover:shadow-sm text-gray-600 dark:text-gray-300 transition-all cursor-pointer"
                title={t('이전 날짜')}
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              
              <div className="px-3 flex items-center">
                <input 
                  type="date" 
                  value={attendanceFilterDate} 
                  onChange={e => setAttendanceFilterDate(e.target.value)} 
                  className="bg-transparent border-none p-0 text-center font-bold text-gray-800 dark:text-gray-100 focus:ring-0 text-[15px] w-[130px] cursor-pointer" 
                />
              </div>

              <button 
                type="button"
                onClick={() => changeDateByDays(1)}
                className="p-1.5 rounded hover:bg-white dark:hover:bg-neutral-700 hover:shadow-sm text-gray-600 dark:text-gray-300 transition-all cursor-pointer"
                title={t('다음 날짜')}
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* 우측: 오늘 버튼 */}
          <div className="flex-1 flex justify-end">
            <button 
              type="button"
              onClick={goToToday} 
              className="px-4 py-1.5 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 font-semibold text-sm rounded-md border border-indigo-100 dark:border-indigo-800/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors shadow-sm"
            >
              {t('오늘 (Today)')}</button>
          </div>
        </div>

        {loading ? (
          <div className="py-12 text-center text-gray-400">{t('로딩 중...')}</div>
        ) : (
          <div className="space-y-3">
            {visibleBranches.map(branch => {
                const branchStaff = allStaff.filter(s => s.branch === branch);
                const workTypes = ['근무자', '알바', '프리랜서', '퇴직자'];
                const isExpanded = expandedBranches[branch] !== false;
                
                // 타임라인 기준 설정
                const START_HOUR = 8;
                const END_HOUR = 23;
                const TOTAL_MINUTES = (END_HOUR - START_HOUR) * 60;

                const timeToPercent = (timeStr: string) => {
                  if (!timeStr) return 0;
                  const [h, m] = timeStr.split(':').map(Number);
                  const mins = (h * 60 + m) - (START_HOUR * 60);
                  const clamped = Math.max(0, Math.min(mins, TOTAL_MINUTES));
                  return (clamped / TOTAL_MINUTES) * 100;
                };

                return (
                  <BranchSection key={branch} branch={branch} count={branchStaff.length}>
                    <div className="p-4 space-y-8">{branchStaff.length === 0 ? (
                      <div className="py-6 text-center text-gray-400">{t('이 지점에 등록된 직원이 없습니다.')}</div>
                    ) : (
                        workTypes.map(wt => {
                          const typeStaff = branchStaff.filter(s => s.work_type === wt);
                          if (typeStaff.length === 0) return null;
                          
                          return (
                            <div key={wt} className="space-y-2">
                              <h4 className="font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-2 mb-4">
                                <span className="w-1.5 h-4 bg-indigo-500 rounded-full"></span>
                                {wt} <span className="text-xs text-gray-400 font-normal">({typeStaff.length})</span>
                              </h4>
                              
                              <div className="relative">
                                {/* 직원 목록: 좌측 프로필 고정 + 우측 타임라인만 별도 스크롤 */}
                                <div className="flex">
                                  {/* 좌측 고정 프로필 열 */}
                                  <div className="w-48 shrink-0">
                                    {/* 헤더 공간 맞추기 */}
                                    <div className="h-8"></div>
                                    {typeStaff.map(staff => {
                                      const record = dateAttendances.find(a => a.uid === staff.uid || a.employee_name === staff.user_name || a.employee_name === staff.name);
                                      const empName = staff.user_name || staff.name || '?';
                                      const avatarInitial = empName.charAt(0);
                                      return (
                                        <div key={staff.uid} className="h-14 flex items-center pr-3">
                                          <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm mr-3 shrink-0 shadow-sm ${record?.check_in ? 'bg-indigo-500 text-white' : 'bg-gray-200 dark:bg-neutral-700 text-gray-500 dark:text-gray-400'}`}>
                                            {avatarInitial}
                                          </div>
                                          <div className="flex flex-col min-w-0">
                                            <span className="font-semibold text-gray-800 dark:text-gray-200 text-sm truncate">{empName}</span>
                                            <span className="text-[11px] text-gray-500 dark:text-gray-400 truncate">{staff.rank}</span>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>

                                  {/* 우측 타임라인 스크롤 영역 */}
                                  <div
                                    
                                    className="flex-1 overflow-x-auto select-none cursor-grab active:cursor-grabbing"
                                    onMouseDown={handleTimelineDragStart}
                                    onMouseLeave={handleTimelineDragEnd}
                                    onMouseUp={handleTimelineDragEnd}
                                    onMouseMove={handleTimelineDragMove}
                                    onTouchStart={handleTimelineDragStart}
                                    onTouchEnd={handleTimelineDragEnd}
                                    onTouchCancel={handleTimelineDragEnd}
                                    onTouchMove={handleTimelineDragMove}
                                  >
                                    <div className="min-w-[800px] relative">
                                      {/* 시간축 눈금 헤더 */}
                                      <div className="flex relative h-8 border-b border-gray-100 dark:border-neutral-800 mb-0">
                                        {Array.from({ length: END_HOUR - START_HOUR + 1 }).map((_, i) => {
                                          const hour = START_HOUR + i;
                                          const label = hour < 12 ? `오전 ${hour}시` : hour === 12 ? '오후 12시' : `오후 ${hour - 12}시`;
                                          return (
                                            <div key={i} className="absolute text-[11px] text-gray-400 whitespace-nowrap" style={{ left: `${(i * 60 / TOTAL_MINUTES) * 100}%`, transform: 'translateX(-50%)', top: '4px' }}>
                                              {label}
                                            </div>
                                          );
                                        })}
                                      </div>

                                      {/* 배경 세로선 그리드 */}
                                      <div className="absolute top-8 bottom-0 left-0 right-0 pointer-events-none flex z-0">
                                        {Array.from({ length: END_HOUR - START_HOUR + 1 }).map((_, i) => (
                                          <div key={i} className="absolute top-0 bottom-0 border-l border-gray-100 dark:border-neutral-800" style={{ left: `${(i * 60 / TOTAL_MINUTES) * 100}%` }}></div>
                                        ))}
                                      </div>

                                      {/* 직원별 타임라인 막대 */}
                                      <div className="space-y-0 relative z-10 pt-0">
                                        {typeStaff.map(staff => {
                                          const record = dateAttendances.find(a => a.uid === staff.uid || a.employee_name === staff.user_name || a.employee_name === staff.name);
                                          
                                          let workDuration = '';
                                          let startPct = 0;
                                          let endPct = 0;
                                          let isWorking = false;

                                          if (record && record.check_in) {
                                            startPct = timeToPercent(record.check_in);
                                            if (record.check_out) {
                                              endPct = timeToPercent(record.check_out);
                                              const [h1, m1] = record.check_in.split(':').map(Number);
                                              const [h2, m2] = record.check_out.split(':').map(Number);
                                              let mins = (h2 * 60 + m2) - (h1 * 60 + m1);
                                              if (mins < 0) { mins += 24 * 60; endPct = 100; }
                                              workDuration = `${Math.floor(mins / 60)}시간 ${mins % 60}분 근무`;
                                            } else {
                                              isWorking = true;
                                              const now = new Date();
                                              const kst = new Date(now.getTime() + (9 * 60 * 60 * 1000));
                                              const isToday = attendanceFilterDate === kst.toISOString().split('T')[0];
                                              if (isToday) {
                                                const currentH = Number(kst.toISOString().split('T')[1].slice(0, 2));
                                                const currentM = Number(kst.toISOString().split('T')[1].slice(3, 5));
                                                endPct = timeToPercent(`${currentH}:${currentM}`);
                                                const [h1, m1] = record.check_in.split(':').map(Number);
                                                let mins = (currentH * 60 + currentM) - (h1 * 60 + m1);
                                                if (mins < 0) { mins += 24 * 60; endPct = 100; }
                                                workDuration = `${Math.floor(mins / 60)}시간 ${mins % 60}분 근무 (진행중)`;
                                              } else {
                                                endPct = 100;
                                                workDuration = '퇴근 미체크';
                                              }
                                            }
                                            if (endPct <= startPct) endPct = startPct + 2;
                                          }

                                          return (
                                            <div key={staff.uid} className="h-14 relative flex items-center">
                                              {record?.check_in ? (
                                                <div
                                                  className="absolute h-11 rounded-full overflow-hidden flex flex-col justify-center px-4 bg-blue-100 dark:bg-blue-900/40 border border-blue-200 dark:border-blue-800 shadow-sm"
                                                  style={{ left: `${startPct}%`, width: `${endPct - startPct}%`, minWidth: '160px' }}
                                                >
                                                  <div className="absolute inset-0 opacity-20 pointer-events-none" style={{ backgroundImage: 'repeating-linear-gradient(45deg, transparent, transparent 10px, #2563eb 10px, #2563eb 20px)' }}></div>
                                                  <div className="relative z-10 flex flex-col">
                                                    <span className="text-sm font-bold text-blue-900 dark:text-blue-100 truncate">{record.check_in} - {record.check_out || ''}</span>
                                                    <span className="text-[11px] text-blue-700 dark:text-blue-300 truncate font-medium">{workDuration}</span>
                                                  </div>
                                                </div>
                                              ) : (
                                                <div className="absolute h-10 flex items-center px-4 rounded-full bg-gray-50 dark:bg-neutral-800/50 border border-gray-100 dark:border-neutral-800" style={{ left: '0%', width: '100px' }}>
                                                  <span className="text-xs text-gray-400">{t('미출근')}</span>
                                                </div>
                                              )}
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </BranchSection>
                );
              })}
          </div>
        )}
      </div>
    );
  };

  // ── 급여 탭 렌더 ──
  const renderPayroll = () => {
    const filtered = payrolls.filter(p => !payrollFilterMonth || p.month === payrollFilterMonth);
    return (
      <div className="space-y-4">
        {payday && new Date().getDate() === Number(payday) && (
          <div className="bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400 p-4 rounded-xl border border-blue-100 dark:border-blue-900 flex items-center gap-3">
            <span className="text-xl">🔔</span>
            <span className="font-bold">{t('오늘은 우리 회사 급여일(')}{payday}{t('일)입니다! 미지급 급여 명세를 확인하세요.')}</span>
          </div>
        )}

        <div className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 p-4 flex flex-wrap items-center gap-3">
          {isDirectorOrAbove && uniqueBranches.length > 1 && (
            <select value={branchFilter} onChange={e => setBranchFilter(e.target.value)} className="px-3 py-1.5 border border-gray-300 dark:border-neutral-700 rounded-md text-sm bg-transparent">
              <option value="">{t('전 지점 (섹션 분리)')}</option>
              {uniqueBranches.map(b => <option key={b} value={b}>{b}</option>)}
            </select>
          )}
          <div className="flex items-center gap-2 ml-auto">
            <label className="text-sm text-gray-500">{t('귀속월:')}</label>
            <input type="month" value={payrollFilterMonth} onChange={e => setPayrollFilterMonth(e.target.value)} className="px-3 py-1.5 border border-gray-300 dark:border-neutral-700 rounded-md text-sm bg-transparent" />
            {payrollFilterMonth && <button onClick={() => setPayrollFilterMonth('')} className="text-xs text-indigo-500">{t('초기화')}</button>}
          </div>
          {canViewAllPayroll && (
            <div className="flex items-center gap-2 text-sm text-gray-500 border-l dark:border-neutral-700 pl-3">
              <span>{t('급여일: 매월')}</span>
              <input type="number" min="1" max="31" value={payday} onChange={e => setPayday(e.target.value)} onBlur={handleSavePayday} placeholder={t('일')} className="w-14 px-2 py-1 border border-gray-300 dark:border-neutral-700 rounded bg-transparent text-center" />
              <span>{t('일')}</span>
            </div>
          )}
        </div>

        {loading ? (
          <div className="py-12 text-center text-gray-400">{t('로딩 중...')}</div>
        ) : (
          visibleBranches.map(branch => {
            const rows = filtered.filter(p => p.branch === branch);
            const totalNet = rows.filter(p => p.status === 'PAID').reduce((s: number, p: any) => s + (p.net_pay || 0), 0);
            const workTypes = ['근무자', '알바', '프리랜서', '퇴직자'];
            
            return (
              <BranchSection key={branch} branch={branch} count={rows.length}>
                {rows.length > 0 && totalNet > 0 && (
                  <div className="px-4 py-2 bg-indigo-50 dark:bg-indigo-900/10 border-b dark:border-neutral-800 text-sm text-indigo-700 dark:text-indigo-300 font-medium">
                    {t('이 지점 지급완료 합계:')}{totalNet.toLocaleString()}{t('원')}</div>
                )}
                <div className="p-4 space-y-6">
                  {rows.length === 0 ? (
                    <div className="py-6 text-center text-gray-400">{t('이 지점의 급여 기록이 없습니다.')}</div>
                  ) : (
                    workTypes.map(wt => {
                      const typeRows = rows.filter(r => r.work_type === wt);
                      if (typeRows.length === 0) return null;
                      return (
                        <div key={wt} className="space-y-2">
                          <h4 className="font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-2">
                            <span className="w-1.5 h-4 bg-indigo-500 rounded-full"></span>
                            {wt} <span className="text-xs text-gray-400 font-normal">({typeRows.length})</span>
                          </h4>
                          <div className="border border-gray-100 dark:border-neutral-800 rounded-lg overflow-hidden">
                            <table className="w-full text-sm">
                              <thead className="bg-gray-50 dark:bg-neutral-800 text-xs uppercase text-gray-500">
                                <tr><th className="px-4 py-2 text-left">{t('이름')}</th><th className="px-4 py-2 text-center">{t('귀속월')}</th><th className="px-4 py-2 text-right">{t('기본급')}</th><th className="px-4 py-2 text-right">{t('상여/공제')}</th><th className="px-4 py-2 text-right">{t('실수령액')}</th><th className="px-4 py-2 text-center">{t('메모')}</th><th className="px-4 py-2 text-center">{t('상태')}</th></tr>
                              </thead>
                              <tbody className="divide-y divide-gray-100 dark:divide-neutral-800">
                                {typeRows.map(p => (
                                  <tr key={p.id} className="hover:bg-gray-50 dark:hover:bg-neutral-800/50">
                                    <td className="px-4 py-2 font-medium">{p.employee_name} <span className="text-xs text-gray-400">{p.rank}</span></td>
                                    <td className="px-4 py-2 text-center text-gray-500">{p.month}</td>
                                    <td className="px-4 py-2 text-right">{p.base_salary?.toLocaleString()}{t('원')}</td>
                                    <td className="px-4 py-2 text-right text-[11px]">
                                      <span className="text-blue-600">+{p.bonus?.toLocaleString()}</span> / <span className="text-red-500">-{p.deduction?.toLocaleString()}</span>
                                    </td>
                                    <td className="px-4 py-2 text-right font-bold text-indigo-600">{p.net_pay?.toLocaleString()}{t('원')}</td>
                                    <td className="px-4 py-2 text-center text-[11px] text-gray-500 truncate max-w-[80px]" title={p.memo}>{p.memo || '-'}</td>
                                    <td className="px-4 py-2 text-center">
                                                                              <button onClick={() => { setSelectedPayroll(p); setShowPayStubViewer(true); }} className="px-2 py-1 bg-blue-50 text-blue-600 border border-blue-200 hover:bg-blue-100 rounded text-xs font-medium transition">{t('명세서')}</button>
                                        {canViewAllPayroll
                                        ? <button onClick={() => handleTogglePaid(p.id, p.status)} className={`px-2 py-0.5 rounded-full text-[11px] font-semibold hover:opacity-80 transition ${p.status === 'PAID' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500 border border-gray-200'}`}>{p.status === 'PAID' ? '지급완료' : '미지급'}</button>
                                        : <span className={`px-2 py-0.5 rounded-full text-[11px] ${p.status === 'PAID' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>{p.status === 'PAID' ? '지급완료' : '미지급'}</span>
                                      }
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </BranchSection>
            );
          })
        )}
      </div>
    );
  };

  // ── 휴가 탭 렌더 ──
  const renderLeave = () => {
    const [year, month] = leaveMonth.split('-').map(Number);
    const daysInMonth = new Date(year, month, 0).getDate();
    const firstDay = new Date(year, month - 1, 1).getDay();
    const days = Array.from({ length: daysInMonth }, (_, i) => i + 1);
    const blanks = Array.from({ length: firstDay }, (_, i) => i);

    return (
      <div className="space-y-4">
        <div className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 p-4 flex flex-wrap items-center gap-3">
          {isDirectorOrAbove && uniqueBranches.length > 1 && (
            <select value={branchFilter} onChange={e => setBranchFilter(e.target.value)} className="px-3 py-1.5 border border-gray-300 dark:border-neutral-700 rounded-md text-sm bg-transparent">
              <option value="">{t('전 지점 (달력 합산)')}</option>
              {uniqueBranches.map(b => <option key={b} value={b}>{b}</option>)}
            </select>
          )}
          <input type="month" value={leaveMonth} onChange={e => setLeaveMonth(e.target.value)} className="px-3 py-1.5 border border-gray-300 dark:border-neutral-700 rounded-md text-sm bg-transparent ml-auto" />
        </div>

        {/* 달력 */}
        <div className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 p-4">
          <h3 className="font-semibold text-gray-800 dark:text-gray-200 mb-3">{t('휴가 일정 달력')}</h3>
          <div className="grid grid-cols-7 gap-px bg-gray-200 dark:bg-neutral-700 rounded-lg overflow-hidden">
            {['일', '월', '화', '수', '목', '금', '토'].map(d => (
              <div key={d} className="bg-white dark:bg-neutral-900 text-center py-2 text-xs font-medium text-gray-500">{d}</div>
            ))}
            {blanks.map(b => <div key={`b-${b}`} className="bg-white dark:bg-neutral-900 min-h-[80px] p-1" />)}
            {days.map(d => {
              const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
              const dayLeaves = leaves.filter(l =>
                l.start_date <= dateStr && l.end_date >= dateStr &&
                l.status === 'APPROVED' &&
                (!effectiveBranchFilter || l.branch === effectiveBranchFilter)
              );
              const isToday = dateStr === new Date().toISOString().split('T')[0];
              return (
                <div key={d} className={`bg-white dark:bg-neutral-900 min-h-[80px] p-1.5 flex flex-col gap-0.5 ${isToday ? 'ring-2 ring-indigo-400 ring-inset' : ''}`}>
                  <span className={`text-xs font-medium ${new Date(`${dateStr}T00:00:00`).getDay() === 0 ? 'text-red-500' : 'text-gray-700 dark:text-gray-300'}`}>{d}</span>
                  {dayLeaves.map(l => (
                    <div key={l.id} className="px-1 py-0.5 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 rounded text-[10px] truncate" title={`${l.employee_name} (${l.type}) - ${l.branch}`}>
                      {l.employee_name} <span className="text-[9px] opacity-70">({l.branch})</span>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </div>

        {/* 지점별 신청 내역 섹션 */}
        <div className="space-y-3">
          <h3 className="font-semibold text-gray-800 dark:text-gray-200">{t('이번 달 휴가 신청 내역 (지점별)')}</h3>
          {visibleBranches.map(branch => {
            const rows = leaves.filter(l => l.start_date.startsWith(leaveMonth) && l.branch === branch);
            return (
              <BranchSection key={branch} branch={branch} count={rows.length}>
                <ul className="divide-y divide-gray-100 dark:divide-neutral-800">
                  {rows.length === 0
                    ? <li className="py-4 text-center text-sm text-gray-400">{t('이 지점의 신청 내역이 없습니다.')}</li>
                    : rows.map(l => (
                      <li key={l.id} className="flex items-center justify-between px-4 py-3 text-sm hover:bg-gray-50 dark:hover:bg-neutral-800/50">
                        <span><span className="font-medium">{l.employee_name}</span> <span className="text-xs text-gray-400">{l.rank}</span> · {l.type} ({l.start_date} ~ {l.end_date}) {l.reason && <span className="text-gray-400">- {l.reason}</span>}</span>
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${l.status === 'APPROVED' ? 'bg-green-100 text-green-700' : l.status === 'REJECTED' ? 'bg-red-100 text-red-600' : 'bg-yellow-100 text-yellow-700'}`}>
                          {l.status === 'APPROVED' ? '승인' : l.status === 'REJECTED' ? '반려' : '검토중'}
                        </span>
                      </li>
                    ))
                  }
                </ul>
              </BranchSection>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <SubscriptionGuard moduleId="hr">
      <div className="p-6 max-w-7xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold flex items-center gap-2 text-gray-900 dark:text-white">
            <Users className="text-indigo-500" /> {t('인사 &amp; 급여 관리')}</h1>
          <div className="flex gap-2">
            {tab === 'attendance' && (
              <button onClick={handleCheckIn} className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium ${isCheckedIn ? 'bg-orange-500 hover:bg-orange-600 text-white' : 'bg-green-500 hover:bg-green-600 text-white'}`}>
                <Clock className="w-4 h-4" /> {isCheckedIn ? '퇴근 처리' : '출근 처리'}
              </button>
            )}
            {tab === 'payroll' && canViewAllPayroll && (
                <>
                  <button onClick={() => setShowPayrollSettings(true)} className="flex items-center gap-2 px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 dark:bg-neutral-800 dark:text-gray-300 rounded-lg text-sm font-medium">
                    {t('⚙️ 급여 설정')}</button>
                  <button onClick={() => setShowPayrollForm(true)} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium"><Plus className="w-4 h-4" />{t('급여 등록')}</button>
                </>
              )}
            {tab === 'leave' && <button onClick={() => setShowLeaveForm(true)} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium"><Plus className="w-4 h-4" />{t('휴가 신청')}</button>}
          </div>
        </div>

        {/* 인사/급여 대시보드 KPI 카드 4종 요약 */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-4 shadow-sm flex items-center gap-3">
            <div className="p-3 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 rounded-xl">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-gray-500 font-medium">{t('오늘 출근율')}</p>
              <p className="text-lg font-bold text-gray-900 dark:text-white">
                {allStaff.length > 0 ? Math.round((attendances.filter(a => a.date === todayKST && a.check_in).length / allStaff.length) * 100) : 0}%
                <span className="text-xs text-gray-400 font-normal ml-1">({attendances.filter(a => a.date === todayKST && a.check_in).length}/{allStaff.length}{t('명)')}</span>
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-4 shadow-sm flex items-center gap-3">
            <div className="p-3 bg-green-50 dark:bg-green-900/30 text-green-600 rounded-xl">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-gray-500 font-medium">{t('이번 달 휴가 승인')}</p>
              <p className="text-lg font-bold text-gray-900 dark:text-white">
                {leaves.filter(l => l.start_date.startsWith(new Date().toISOString().slice(0, 7)) && l.status === 'APPROVED').length}{t('건')}<span className="text-xs text-amber-500 font-normal ml-1">{t('(대기')}{leaves.filter(l => l.status === 'PENDING').length}{t('건)')}</span>
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-4 shadow-sm flex items-center gap-3">
            <div className="p-3 bg-blue-50 dark:bg-blue-900/30 text-blue-600 rounded-xl">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-gray-500 font-medium">{t('급여일 디데이')}</p>
              <p className="text-lg font-bold text-gray-900 dark:text-white">
                {payday ? `매월 ${payday}일` : '미설정'}
                <span className="text-xs text-indigo-500 font-normal ml-1">({payday && new Date().getDate() === Number(payday) ? 'TODAY!' : payday ? `D-${(Number(payday) - new Date().getDate() + 31) % 31}` : '-'})</span>
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-4 shadow-sm flex items-center gap-3">
            <div className="p-3 bg-amber-50 dark:bg-amber-900/30 text-amber-600 rounded-xl">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-gray-500 font-medium">{t('근태 예외 (미퇴근)')}</p>
              <p className="text-lg font-bold text-gray-900 dark:text-white">
                {attendances.filter(a => a.check_in && !a.check_out && a.date !== todayKST).length}{t('건')}</p>
            </div>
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
          {[{ key: 'attendance', label: '⏱ 근태 기록' }, { key: 'payroll', label: '💰 급여 명세' }, { key: 'leave', label: '🏖 휴가 관리' }, { key: 'staff', label: '👥 직원 관리' }].map(item => (
            <button key={item.key} onClick={() => switchTab(item.key)}
              className={`px-4 py-2 rounded-md text-sm font-medium transition ${tab === item.key ? 'bg-white dark:bg-neutral-900 shadow text-indigo-600' : 'text-gray-500'}`}>
              {t(item.label)}
            </button>
          ))}
        </div>

        {/* 탭 콘텐츠 */}
        {tab === 'attendance' && renderAttendance()}
        {tab === 'payroll' && renderPayroll()}
        {tab === 'leave' && renderLeave()}
        {tab === 'staff' && (
          <div className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 p-2">
            <StaffManagement />
          </div>
        )}

        {/* 급여 등록 모달 */}
        {showPayrollForm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-md border border-gray-200 dark:border-neutral-800">
              <div className="flex items-center justify-between p-5 border-b dark:border-neutral-800"><h2 className="font-bold dark:text-white">{t('급여 명세 등록')}</h2><button onClick={() => setShowPayrollForm(false)}><X className="w-5 h-5 text-gray-400" /></button></div>
              <form onSubmit={handlePayroll} className="p-5 space-y-4">
                {[
                  { label: '직원명 *', key: 'employee_name', placeholder: '예: 홍길동', type: 'text' },
                  { label: '귀속 연월', key: 'month', placeholder: '', type: 'month' },
                  { label: '기본급 (원) *', key: 'base_salary', placeholder: '예: 3000000', type: 'number' },
                  { label: '상여금 (원)', key: 'bonus', placeholder: '예: 300000', type: 'number' },
                  { label: '공제액 (원)', key: 'deduction', placeholder: '예: 350000', type: 'number' },
                ].map(f => (
                  <div key={f.key}>
                    <label className="text-sm font-medium text-gray-700 dark:text-gray-300">{f.label}</label>
                    <input type={f.type} required={f.label.includes('*')} placeholder={f.placeholder} value={(payrollForm as any)[f.key]}
                      onChange={e => setPayrollForm(p => ({ ...p, [f.key]: e.target.value }))}
                      className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" />
                  </div>
                ))}
                <div>
                  <label className="text-sm font-medium text-gray-700 dark:text-gray-300">{t('비고 (메모)')}</label>
                  <input type="text" value={payrollForm.memo} onChange={e => setPayrollForm(prev => ({ ...prev, memo: e.target.value }))} className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" placeholder={t('예: 야근 수당 포함')} />
                </div>
                {payrollForm.base_salary && (
                  <div className="bg-indigo-50 dark:bg-indigo-900/20 rounded-lg p-3 text-sm text-indigo-700">
                    {t('예상 실수령액:')}<b>{(Number(payrollForm.base_salary) + Number(payrollForm.bonus || 0) - Number(payrollForm.deduction || 0)).toLocaleString()}{t('원')}</b>
                  </div>
                )}
                <div className="flex gap-3 pt-2">
                  <button type="button" onClick={() => setShowPayrollForm(false)} className="flex-1 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm">{t('취소')}</button>
                  <button type="submit" className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium">{t('등록')}</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* 휴가 신청 모달 */}
        {showLeaveForm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-md border border-gray-200 dark:border-neutral-800">
              <div className="flex items-center justify-between p-5 border-b dark:border-neutral-800"><h2 className="font-bold dark:text-white">{t('휴가 신청')}</h2><button onClick={() => setShowLeaveForm(false)}><X className="w-5 h-5 text-gray-400" /></button></div>
              <form onSubmit={handleLeave} className="p-5 space-y-4">
                <div><label className="text-sm font-medium text-gray-700 dark:text-gray-300">{t('신청자명 *')}</label><input required value={leaveForm.employee_name} onChange={e => setLeaveForm(f => ({ ...f, employee_name: e.target.value }))} className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" placeholder={t('본인 이름 입력')} /></div>
                <div><label className="text-sm font-medium text-gray-700 dark:text-gray-300">{t('휴가 구분')}</label>
                  <select value={leaveForm.type} onChange={e => setLeaveForm(f => ({ ...f, type: e.target.value }))} className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-900">
                    {['연차', '반차(오전)', '반차(오후)', '병가', '경조사', '공가'].map(opt => <option key={opt}>{opt}</option>)}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div><label className="text-sm font-medium text-gray-700 dark:text-gray-300">{t('시작일 *')}</label><input required type="date" value={leaveForm.start_date} onChange={e => setLeaveForm(f => ({ ...f, start_date: e.target.value }))} className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" /></div>
                  <div><label className="text-sm font-medium text-gray-700 dark:text-gray-300">{t('종료일')}</label><input type="date" value={leaveForm.end_date} onChange={e => setLeaveForm(f => ({ ...f, end_date: e.target.value }))} className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" /></div>
                </div>
                <div><label className="text-sm font-medium text-gray-700 dark:text-gray-300">{t('사유')}</label><input value={leaveForm.reason} onChange={e => setLeaveForm(f => ({ ...f, reason: e.target.value }))} className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" placeholder={t('선택 입력')} /></div>
                <div className="flex gap-3">
                  <button type="button" onClick={() => setShowLeaveForm(false)} className="flex-1 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm">{t('취소')}</button>
                  <button type="submit" className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium">{t('신청')}</button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>

      {/* Modals for Settings and Stub Viewer */}
      <PayrollSettingsModal 
        companyCode={appUser?.company_code || ''}
        isOpen={showPayrollSettings}
        onClose={() => setShowPayrollSettings(false)}
        onSaved={setPayrollSettings}
      />
      <PayStubViewer
        companyCode={appUser?.company_code || ''}
        payroll={selectedPayroll}
        settings={payrollSettings}
        isOpen={showPayStubViewer}
        onClose={() => setShowPayStubViewer(false)}
        companyName={appUser?.company_name || '우리회사'}
      />
    </SubscriptionGuard>
  );
}

export default function HRModule() {
    const { t } = useLanguage();
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">{t('로딩 중...')}</div>}>
      <HRContent />
    </Suspense>
  );
}
