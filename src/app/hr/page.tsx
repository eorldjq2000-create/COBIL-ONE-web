"use client";
import * as XLSX from 'xlsx';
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

const DEFAULT_BRANCH = '본사';

function HRContent() {
  const { appUser, currentViewBranchId, setCurrentViewBranchId } = useAuth();
  const searchParams = useSearchParams();
  const router = useRouter();

  const hasCustomPermission = appUser?.role === 'master' || appUser?.role === 'admin' || appUser?.custom_permissions?.canViewHR !== false;

  const tab = (searchParams.get('tab') as 'attendance' | 'payroll' | 'leave' | 'staff') || 'attendance';
  const switchTab = (t: string) => router.push(`/hr?tab=${t}`, { scroll: false });

  const [attendances, setAttendances] = useState<any[]>([]);
  const [allStaff, setAllStaff] = useState<any[]>([]);
  const [payrolls, setPayrolls] = useState<any[]>([]);
  const [employeeAttStats, setEmployeeAttStats] = useState<Record<string, any>>({});
  
  // 알바/프리랜서 직접기입 및 정산형태 상태
  const [isDirectInput, setIsDirectInput] = useState(false);
  const [payCalcType, setPayCalcType] = useState('DAILY'); // 'DAILY' (일당제) | 'HOURLY' (시급제)
  const [jobStartDate, setJobStartDate] = useState('');
  const [jobEndDate, setJobEndDate] = useState('');
  const [checkedBranches, setCheckedBranches] = useState<string[]>([]);
  const [leaves, setLeaves] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const todayKST = new Date(new Date().getTime() + 9 * 60 * 60 * 1000).toISOString().split('T')[0];
  const [attendanceFilterDate, setAttendanceFilterDate] = useState(todayKST);
  const [showPayrollForm, setShowPayrollForm] = useState(false);
  const [showLeaveForm, setShowLeaveForm] = useState(false);
  const [showPayrollSettings, setShowPayrollSettings] = useState(false);
  const [showLedgerModal, setShowLedgerModal] = useState(false);
  const [ledgerType, setLedgerType] = useState<'staff' | 'parttime'>('staff');
  const [ledgerBranch, setLedgerBranch] = useState('');
  const [ledgerSelectedMembers, setLedgerSelectedMembers] = useState<Record<string, boolean>>({});
  const [ledgerEdits, setLedgerEdits] = useState<Record<string, any>>({}); // Live edits mapping docId -> field -> value
  const [showPayStubViewer, setShowPayStubViewer] = useState(false);
  const [selectedPayroll, setSelectedPayroll] = useState<any>(null);
  const [payrollSettings, setPayrollSettings] = useState<PayrollSettings>(defaultPayrollSettings);
  const [payrollForm, setPayrollForm] = useState({
    employee_uid: '',
    employee_name: '',
    base_salary: '',
    bonus: '0',
    deduction: '',
    month: new Date().toISOString().slice(0, 7),
    memo: '',
    working_days: '',
    total_working_hours: '',
    wage_rate: '',
    tax_type: 'FREELANCER_3_3',
    start_date: '',
    end_date: ''
  });
  const [payStubInitialEdit, setPayStubInitialEdit] = useState(false);
  const [leaveMonth, setLeaveMonth] = useState(new Date().toISOString().slice(0, 7));
  const [leaveForm, setLeaveForm] = useState({ employee_name: '', type: '연차', start_date: '', end_date: '', reason: '' });
  const [payrollFilterMonth, setPayrollFilterMonth] = useState(new Date().toISOString().slice(0, 7));
  const [payday, setPayday] = useState('');
  const branchFilter = currentViewBranchId === 'HQ' ? DEFAULT_BRANCH : (currentViewBranchId || '');
  const setBranchFilter = (val: string) => setCurrentViewBranchId(val === DEFAULT_BRANCH ? 'HQ' : (val || null));
  const [uniqueBranches, setUniqueBranches] = useState<string[]>([]);
  // 지점별 섹션 펼침/접힘
  const [expandedBranches, setExpandedBranches] = useState<Record<string, boolean>>({});
  // 타임라인 가로 드래그 상태 (ref 방식, 클로저 스테일 방지)

  const canViewAllPayroll = appUser?.role === 'master' || appUser?.rank === '대표' || appUser?.custom_permissions?.canViewAllPayroll;
  const isDirectorOrAbove = appUser?.role === 'master' || appUser?.rank === '대표' || appUser?.rank === '이사';
  const myBranch = (appUser as any)?.branch || DEFAULT_BRANCH;
  // 이사/대표는 선택한 지점 or 전체, 그 외는 본인 지점만
  const effectiveBranchFilter = isDirectorOrAbove ? branchFilter : myBranch;

  // 작업 시작일/종료일 선택 시 근무 일수 자동 계산
  useEffect(() => {
    if (jobStartDate && jobEndDate) {
      const start = new Date(jobStartDate);
      const end = new Date(jobEndDate);
      const diffTime = Math.abs(end.getTime() - start.getTime());
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
      setPayrollForm(prev => ({
        ...prev,
        working_days: String(diffDays)
      }));
    }
  }, [jobStartDate, jobEndDate]);

  // 알바/프리랜서 실시간 세금 및 지급합계 계산
  useEffect(() => {
    const days = Number(payrollForm.working_days || 0);
    const hours = Number(payrollForm.total_working_hours || 0);
    const rate = Number(payrollForm.wage_rate || 0);
    const calculatedBase = hours > 0 ? (hours * rate) : (days * rate);
    
    let calculatedDeduction = 0;
    if (payrollForm.tax_type === 'FREELANCER_3_3') {
      calculatedDeduction = Math.floor(calculatedBase * 0.033 / 10) * 10;
    } else if (payrollForm.tax_type === 'FOUR_INSURANCES') {
      const rateSum = (payrollSettings.nationalPension + payrollSettings.healthInsurance + payrollSettings.employmentInsurance + payrollSettings.incomeTaxRate) / 100;
      calculatedDeduction = Math.floor(calculatedBase * rateSum / 10) * 10;
    }

    setPayrollForm(prev => {
      if (Number(prev.base_salary) === calculatedBase && Number(prev.deduction) === calculatedDeduction) return prev;
      return {
        ...prev,
        base_salary: String(calculatedBase || ''),
        deduction: String(calculatedDeduction || '')
      };
    });
  }, [payrollForm.working_days, payrollForm.total_working_hours, payrollForm.wage_rate, payrollForm.tax_type, payrollSettings]);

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
      const targetMonth = payrollFilterMonth || new Date().toISOString().slice(0, 7);
      const startDay = targetMonth + '-01';
      const endDay = targetMonth + '-31';
      const apiPromise = (async () => {
        try {
          const token = await auth.currentUser?.getIdToken();
          if (!token) return { hrSettingsData: {}, usersData: [] };
          const res = await fetch("/api/companies/branches", { headers: { "Authorization": "Bearer " + token } });
          if (res.ok) {
            const data = await res.json();
            return {
              hrSettingsData: { branches: data.branches, branch_codes: data.branch_codes, payday: data.payday || '' },
              usersData: data.staff || []
            };
          }
        } catch (err) {
          console.error("Parallel API Fetch error:", err);
        }
        return { hrSettingsData: {}, usersData: [] };
      })();

      const [attSnap, paySnap, leaveSnap, apiResult] = await Promise.all([
        getDocs(query(collection(db, 'Companies', cc, 'Attendance'), where('date', '>=', startDay), where('date', '<=', endDay))),
        getDocs(collection(db, 'Companies', cc, 'Payrolls')),
        getDocs(collection(db, 'Companies', cc, 'LeaveRequests')),
        apiPromise
      ]);

      const hrSettingsData = apiResult.hrSettingsData;
      const usersData = apiResult.usersData;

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
      setCheckedBranches(allBranches);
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

      // --- 지점 직원별 근태 기록 집계 계산 및 저장 ---
      const attRecords = attSnap.docs.map(d => d.data());
      const statsMap = {};
      
      mappedStaff.forEach(staff => {
        const staffRecords = attRecords.filter(r => {
          if (staff.uid && r.uid) return r.uid === staff.uid;
          const empName = (r.employee_name || r.user_name || r.name || '').trim();
          return empName === (staff.user_name || staff.name || '').trim();
        });

        let workingDays = 0;
        let totalWorkingHours = 0;
        let nightHours = 0;
        let holidayHours = 0;
        const weeklyHours = {};
        let dailyOvertimeTotal = 0;

        staffRecords.forEach(r => {
          if (!r.check_in) return;
          workingDays++;
          if (!r.check_out) return;
          
          const [inH, inM] = r.check_in.split(':').map(Number);
          const [outH, outM] = r.check_out.split(':').map(Number);
          
          let durationMinutes = (outH * 60 + outM) - (inH * 60 + inM);
          if (durationMinutes < 0) durationMinutes += 24 * 60;
          
          let breakMinutes = 0;
          if (durationMinutes >= 9 * 60) {
            breakMinutes = 60;
          } else if (durationMinutes >= 4.5 * 60) {
            breakMinutes = 30;
          }
          
          let hours = (durationMinutes - breakMinutes) / 60;
          totalWorkingHours += hours;
          
          const d = new Date(r.date);
          const dayOfWeek = d.getDay();
          
          const dCpy = new Date(d);
          dCpy.setHours(0, 0, 0, 0);
          dCpy.setDate(dCpy.getDate() + 3 - (dCpy.getDay() + 6) % 7);
          const week1 = new Date(dCpy.getFullYear(), 0, 4);
          const weekNum = 1 + Math.round(((dCpy.getTime() - week1.getTime()) / 86400000 - 3 + (week1.getDay() + 6) % 7) / 7);
          const weekStr = dCpy.getFullYear() + '-W' + weekNum;
          
          if (!weeklyHours[weekStr]) weeklyHours[weekStr] = 0;
          
          const startMin = inH * 60 + inM;
          const endMin = startMin + durationMinutes;
          
          const getOverlap = (s1, e1, s2, e2) => Math.max(0, Math.min(e1, e2) - Math.max(s1, s2));
          let nightMins = getOverlap(startMin, endMin, 1320, 1800) + getOverlap(startMin, endMin, 0, 360);
          
          if (nightMins > 0) nightHours += nightMins / 60;
          
          if (dayOfWeek === 0) {
            holidayHours += hours;
          } else {
            let dailyReg = hours;
            if (hours > 8) {
              dailyOvertimeTotal += (hours - 8);
              dailyReg = 8;
            }
            weeklyHours[weekStr] += dailyReg;
          }
        });

        let weeklyOvertimeTotal = 0;
        Object.values(weeklyHours).forEach(regHours => {
          if (regHours > 40) weeklyOvertimeTotal += (regHours - 40);
        });

        statsMap[staff.uid] = {
          workingDays,
          totalWorkingHours: Number(totalWorkingHours.toFixed(1)),
          overtimeHours: Number((dailyOvertimeTotal + weeklyOvertimeTotal).toFixed(1)),
          extendedHours: Number((dailyOvertimeTotal + weeklyOvertimeTotal).toFixed(1)),
          nightHours: Number(nightHours.toFixed(1)),
          holidayHours: Number(holidayHours.toFixed(1))
        };
      });
      setEmployeeAttStats(statsMap);

      const allPayrolls = paySnap.docs.map(d => attachBranch({ id: d.id, ...d.data() }));
      setPayrolls(sortDesc(canViewAllPayroll ? allPayrolls : allPayrolls.filter(p => p.employee_name === appUser.name || p.employee_name === (appUser as any).user_name)));

      setLeaves(sortDesc(leaveSnap.docs.map(d => attachBranch({ id: d.id, ...d.data() }))));

      if (hrSettingsData.payday) setPayday(hrSettingsData.payday);
    } catch (e) {
      console.error(e);
      toast.error('데이터 로드 실패');
    } finally {
      setLoading(false);
    }
  }, [appUser?.company_code, appUser?.uid, appUser?.user_name, appUser?.name, canViewAllPayroll, payrollFilterMonth]);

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

  // 지점별 월간 급여대장 엑셀 일괄 다운로드
  const handleDownloadPayrollLedger = () => {
    const targetMonth = payrollFilterMonth || new Date().toISOString().slice(0, 7);
    const ledgerData = [];
    ledgerData.push([targetMonth + ' 귀속 급여대장 (지점 통합)']);
    ledgerData.push([]);
    ledgerData.push(['이름', '지점', '직종', '직급', '기본급', '성과/수당', '공제액', '실수령액', '지급상태', '비고']);
    
    const activeStaff = allStaff.filter(s => {
      const hasSaved = payrolls.some(p => p.month === targetMonth && (p.employee_uid === s.uid || p.employee_name === (s.user_name || s.name)));
      return s.work_type !== '퇴직자' || hasSaved;
    });

    const rows = activeStaff.map(staff => {
      const saved = payrolls.find(p => p.month === targetMonth && (p.employee_uid === staff.uid || p.employee_name === (staff.user_name || staff.name)));
      if (saved) return saved;

      const pastPayrolls = payrolls.filter(p => p.employee_name === (staff.user_name || staff.name));
      const defaultBase = pastPayrolls.length > 0 ? Number(pastPayrolls[0].base_salary) : 2100000;
      const stats = employeeAttStats[staff.uid] || { overtimeHours: 0, extendedHours: 0, nightHours: 0, holidayHours: 0 };
      
      const mult = payrollSettings.isFiveOrMore !== false ? 1.5 : 1.0;
      const nightMult = payrollSettings.isFiveOrMore !== false ? 0.5 : 0;
      const hourlyWage = Math.floor(defaultBase / 209);
      
      const calculatedBonus = Math.floor(
        (stats.overtimeHours * hourlyWage * mult) +
        (stats.extendedHours * hourlyWage * mult) +
        (stats.nightHours * hourlyWage * nightMult) +
        (stats.holidayHours * hourlyWage * mult)
      );
      
      const taxable = defaultBase + calculatedBonus;
      const pension = Math.floor(taxable * (payrollSettings.nationalPension / 100) / 10) * 10;
      const health = Math.floor(taxable * (payrollSettings.healthInsurance / 100) / 10) * 10;
      const longTermCare = Math.floor(health * (payrollSettings.longTermCare / 100) / 10) * 10;
      const employment = Math.floor(taxable * (payrollSettings.employmentInsurance / 100) / 10) * 10;
      const incomeTax = Math.floor(taxable * (payrollSettings.incomeTaxRate / 100) / 10) * 10;
      const localTax = Math.floor(incomeTax * (payrollSettings.localTaxRate / 100) / 10) * 10;
      const totalDeduction = pension + health + longTermCare + employment + incomeTax + localTax;

      return {
        employee_name: staff.user_name || staff.name,
        branch: staff.branch || DEFAULT_BRANCH,
        work_type: staff.work_type || '근무자',
        rank: staff.rank || '사원',
        base_salary: defaultBase,
        bonus: calculatedBonus,
        deduction: totalDeduction,
        net_pay: taxable - totalDeduction,
        status: 'UNPAID',
        memo: '미지정'
      };
    });

    const filteredRows = rows.filter(r => checkedBranches.includes(r.branch));

    filteredRows.forEach(r => {
      ledgerData.push([
        r.employee_name,
        r.branch,
        r.work_type,
        r.rank,
        r.base_salary,
        r.bonus,
        r.deduction,
        r.net_pay,
        r.status === 'PAID' ? '지급완료' : '미지급',
        r.memo || ''
      ]);
    });

    const ws = XLSX.utils.aoa_to_sheet(ledgerData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "급여대장");
    XLSX.writeFile(wb, "급여대장_" + targetMonth + ".xlsx");
    toast.success("급여대장 엑셀 파일이 저장되었습니다.");
  };

  const handleEmployeeSelect = (employeeName: string) => {
    if (!employeeName) {
      setPayrollForm(prev => ({
        ...prev,
        employee_name: '',
        employee_uid: '',
        base_salary: '',
        bonus: '0',
        deduction: '',
        memo: '',
        working_days: '',
        total_working_hours: '',
        wage_rate: '',
        tax_type: 'FREELANCER_3_3'
      }));
      return;
    }

    const staff = allStaff.find(s => (s.user_name || s.name) === employeeName);
    const employeeUid = staff?.uid || '';
    setIsDirectInput(false);
    
    const recent = payrolls.find(p => p.employee_name === employeeName);
    
    if (recent) {
      setPayrollForm(prev => ({
        ...prev,
        employee_name: employeeName,
        employee_uid: employeeUid,
        base_salary: String(recent.base_salary || ''),
        bonus: String(recent.bonus || 0),
        deduction: String(recent.deduction || 0),
        memo: recent.memo || '',
        working_days: String(recent.working_days || ''),
        total_working_hours: String(recent.total_working_hours || ''),
        wage_rate: String(recent.hourly_wage || ''),
        tax_type: recent.tax_type || 'FREELANCER_3_3'
      }));
      toast.info(employeeName + '님의 직전 급여/수당 내역을 추천값으로 불러왔습니다.');
    } else {
      setPayrollForm(prev => ({
        ...prev,
        employee_name: employeeName,
        employee_uid: employeeUid,
        base_salary: '',
        bonus: '0',
        deduction: '',
        memo: '',
        working_days: '',
        total_working_hours: '',
        wage_rate: '',
        tax_type: (staff?.work_type === '프리랜서' ? 'FREELANCER_3_3' : 'FOUR_INSURANCES')
      }));
    }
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
        <h2 className="text-xl font-bold text-neutral-800 dark:text-white mb-2">접근 권한이 없습니다</h2>
        <p className="text-neutral-500 dark:text-neutral-400">
          이 메뉴를 열람할 권한이 부여되지 않았습니다.<br />최고관리자 또는 부서장에게 권한 설정을 요청하세요.
        </p>
      </div>
    );
  }

  // 표시할 지점 목록 결정
  const visibleBranches = effectiveBranchFilter
    ? [effectiveBranchFilter]
    : uniqueBranches;

  // 지점별 섹션 헤더 공통 컴포넌트
  const BranchSection = ({ branch, count, children }: { branch: string, count: number, children: React.ReactNode }) => {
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
            <span className="px-2 py-0.5 bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 text-xs font-semibold rounded-full">{count}건</span>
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
                <option value="">전 지점 통합 (부서별)</option>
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
                title="이전 날짜"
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
                title="다음 날짜"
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
              오늘 (Today)
            </button>
          </div>
        </div>

        {loading ? (
          <div className="py-12 text-center text-gray-400">로딩 중...</div>
        ) : (
          <div className="space-y-3">
            {visibleBranches.map(branch => {
                const branchStaff = allStaff.filter(s => s.branch === branch);
                const workTypes = ['근무자', '알바', '프리랜서', '퇴직자'];
                const isExpanded = expandedBranches[branch] !== false;
                
                // 타임라인 기준 설정
                const START_HOUR = 0;
                const END_HOUR = 24;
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
                      <div className="py-6 text-center text-gray-400">이 지점에 등록된 직원이 없습니다.</div>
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
                                    <div className="min-w-[1800px] relative">
                                      {/* 시간축 눈금 헤더 (30분 단위) */}
                                      <div className="flex relative h-8 border-b border-gray-100 dark:border-neutral-800 mb-0">
                                        {Array.from({ length: (END_HOUR - START_HOUR) * 2 + 1 }).map((_, i) => {
                                          const isHour = i % 2 === 0;
                                          const hour = START_HOUR + Math.floor(i / 2);
                                          if (!isHour && hour === END_HOUR) return null; // 마지막 시간의 30분은 생략
                                          
                                          if (isHour) {
                                            const label = hour === 0 ? '0시(자정)' : hour < 12 ? `오전 ${hour}시` : hour === 12 ? '12시(정오)' : `오후 ${hour - 12}시`;
                                            return (
                                              <div key={i} className="absolute text-[11px] font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap" style={{ left: `${(i * 30 / TOTAL_MINUTES) * 100}%`, transform: 'translateX(-50%)', top: '4px' }}>
                                                {label}
                                              </div>
                                            );
                                          } else {
                                            return (
                                              <div key={i} className="absolute text-[10px] text-gray-400/70 dark:text-gray-500/70 whitespace-nowrap" style={{ left: `${(i * 30 / TOTAL_MINUTES) * 100}%`, transform: 'translateX(-50%)', top: '6px' }}>
                                                30분
                                              </div>
                                            );
                                          }
                                        })}
                                      </div>

                                      {/* 배경 세로선 그리드 (30분 단위) */}
                                      <div className="absolute top-8 bottom-0 left-0 right-0 pointer-events-none flex z-0">
                                        {Array.from({ length: (END_HOUR - START_HOUR) * 2 + 1 }).map((_, i) => {
                                          const isHour = i % 2 === 0;
                                          return (
                                            <div 
                                              key={i} 
                                              className={`absolute top-0 bottom-0 border-l ${isHour ? 'border-gray-200 dark:border-neutral-700' : 'border-gray-100 dark:border-neutral-800/40 border-dashed'}`} 
                                              style={{ left: `${(i * 30 / TOTAL_MINUTES) * 100}%` }}
                                            ></div>
                                          );
                                        })}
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
                                                  <span className="text-xs text-gray-400">미출근</span>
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
    const targetMonth = payrollFilterMonth || new Date().toISOString().slice(0, 7);
    const [year, month] = targetMonth.split('-').map(Number);
    const daysInMonth = new Date(year, month, 0).getDate();
    const firstDay = new Date(year, month - 1, 1).getDay();
    const calendarDays = Array.from({ length: daysInMonth }, (_, i) => i + 1);
    const blanks = Array.from({ length: firstDay }, (_, i) => i);

    // 1. 전체 임직원 중 표시 대상 추출
    const activeStaff = allStaff.filter(s => {
      const hasSaved = payrolls.some(p => p.month === targetMonth && (p.employee_uid === s.uid || p.employee_name === (s.user_name || s.name)));
      return s.work_type !== '퇴직자' || hasSaved;
    });

    // 각 직원별 급여 데이터 매핑 (기저장 내역 혹은 자동 근태 기반 추천 연쇄 계산)
    const rows = activeStaff.map(staff => {
      const saved = payrolls.find(p => p.month === targetMonth && (p.employee_uid === staff.uid || p.employee_name === (staff.user_name || staff.name)));
      if (saved) {
        return { ...saved, isCalculated: false };
      }

      // 저장 내역 없을 시: 자동 계산 제안
      const pastPayrolls = payrolls.filter(p => p.employee_name === (staff.user_name || staff.name));
      const defaultBase = pastPayrolls.length > 0 ? Number(pastPayrolls[0].base_salary) : 2100000;
      
      const stats = employeeAttStats[staff.uid] || { workingDays: 0, totalWorkingHours: 0, overtimeHours: 0, extendedHours: 0, nightHours: 0, holidayHours: 0 };
      
      const mult = payrollSettings.isFiveOrMore !== false ? 1.5 : 1.0;
      const nightMult = payrollSettings.isFiveOrMore !== false ? 0.5 : 0;
      const hourlyWage = Math.floor(defaultBase / 209);
      
      const calculatedBonus = Math.floor(
        (stats.overtimeHours * hourlyWage * mult) +
        (stats.extendedHours * hourlyWage * mult) +
        (stats.nightHours * hourlyWage * nightMult) +
        (stats.holidayHours * hourlyWage * mult)
      );
      
      const taxable = defaultBase + calculatedBonus;
      const pension = Math.floor(taxable * (payrollSettings.nationalPension / 100) / 10) * 10;
      const health = Math.floor(taxable * (payrollSettings.healthInsurance / 100) / 10) * 10;
      const longTermCare = Math.floor(health * (payrollSettings.longTermCare / 100) / 10) * 10;
      const employment = Math.floor(taxable * (payrollSettings.employmentInsurance / 100) / 10) * 10;
      const incomeTax = Math.floor(taxable * (payrollSettings.incomeTaxRate / 100) / 10) * 10;
      const localTax = Math.floor(incomeTax * (payrollSettings.localTaxRate / 100) / 10) * 10;
      
      const totalDeduction = pension + health + longTermCare + employment + incomeTax + localTax;
      const netPay = taxable - totalDeduction;

      return {
        id: 'calc-' + staff.uid,
        employee_uid: staff.uid,
        employee_name: staff.user_name || staff.name,
        branch: staff.branch || DEFAULT_BRANCH,
        work_type: staff.work_type || '근무자',
        rank: staff.rank || '사원',
        base_salary: defaultBase,
        bonus: calculatedBonus,
        deduction: totalDeduction,
        net_pay: netPay,
        month: targetMonth,
        status: 'UNPAID',
        memo: '근태/시급 자동 계산 추천값',
        isCalculated: true,
        working_days: stats.workingDays,
        total_working_hours: stats.totalWorkingHours,
        overtime_hours: stats.overtimeHours,
        extended_hours: stats.extendedHours,
        night_hours: stats.nightHours,
        holiday_hours: stats.holidayHours,
        hourly_wage: hourlyWage
      };
    });

    // 알바/프리랜서 중 직원 리스트에 등록되지 않아 수당 등록 시 직접 기입된 가상 직원들 불러오기
    const directPayrolls = payrolls.filter(p => p.month === targetMonth && p.employee_uid && p.employee_uid.startsWith('ext-'));
    const allCalculatedAndSavedRows = [...rows, ...directPayrolls];

    // 지점 체크박스 필터링 적용
    const filteredRows = allCalculatedAndSavedRows.filter(r => checkedBranches.includes(r.branch));

    return (
      <div className="space-y-6">
        {payday && new Date().getDate() === Number(payday) && (
          <div className="bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400 p-4 rounded-xl border border-blue-100 dark:border-blue-900 flex items-center gap-3">
            <span className="text-xl">🔔</span>
            <span className="font-bold">오늘은 우리 회사 급여일({payday}일)입니다! 미지급 급여 명세를 확인하세요.</span>
          </div>
        )}

        {/* 상단 컨트롤바 */}
        <div className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 p-4 flex flex-wrap items-center gap-4 justify-between">
          <div className="flex items-center gap-2">
            <label className="text-sm text-gray-500 font-semibold">귀속월 조회:</label>
            <input type="month" value={targetMonth} onChange={e => setPayrollFilterMonth(e.target.value)} className="px-3 py-1.5 border border-gray-300 dark:border-neutral-700 rounded-md text-sm bg-transparent font-semibold" />
          </div>

          <div className="flex items-center gap-3">
            {canViewAllPayroll && (
              <div className="flex items-center gap-2 text-sm text-gray-500 mr-2">
                <span>급여일: 매월</span>
                <input type="number" min="1" max="31" value={payday} onChange={e => setPayday(e.target.value)} onBlur={handleSavePayday} placeholder="일" className="w-12 px-2 py-1 border border-gray-300 dark:border-neutral-700 rounded bg-transparent text-center font-bold" />
                <span>일</span>
              </div>
            )}
            <button type="button" onClick={handleDownloadPayrollLedger} className="px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white font-semibold text-xs rounded-md transition shadow-sm font-bold">
              📥 지점별 급여대장 엑셀 다운로드
            </button>
          </div>
        </div>

        {/* 급여 지급 달력 (Payroll Calendar) */}
        <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b dark:border-neutral-800 pb-3">
            <h3 className="font-bold text-gray-800 dark:text-gray-100 flex items-center gap-2">
              📅 {year}년 {month}월 급여 지급 달력
            </h3>
            <span className="text-xs text-gray-400">
              * 설정된 급여일({payday || 15}일)에 지급 대상자가 자동 정렬되며, 알바/프리랜서의 작업 기간이 달력에 자동 매핑됩니다.
            </span>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-gray-500 mb-1">
            <div className="text-red-500">일</div>
            <div>월</div>
            <div>화</div>
            <div>수</div>
            <div>목</div>
            <div>금</div>
            <div className="text-blue-500">토</div>
          </div>

          <div className="grid grid-cols-7 gap-1">
            {blanks.map(b => (
              <div key={'blank-' + b} className="h-28 bg-gray-50/50 dark:bg-neutral-800/10 border border-gray-100 dark:border-neutral-800 rounded-lg"></div>
            ))}
            {calendarDays.map(d => {
              const dateStr = year + '-' + String(month).padStart(2, '0') + '-' + String(d).padStart(2, '0');
              const isPayDay = d === Number(payday || 15);
              const isToday = new Date().getDate() === d && new Date().getMonth() + 1 === month && new Date().getFullYear() === year;

              const dayPayrolls = filteredRows.filter(r => isPayDay && (r.work_type === '근무자' || r.work_type === '퇴직자'));
              const activePartTimes = filteredRows.filter(r => r.start_date && r.end_date && r.start_date <= dateStr && r.end_date >= dateStr && (r.work_type === '알바' || r.work_type === '프리랜서'));

              return (
                <div key={d} className={'h-28 p-1 border rounded-lg flex flex-col justify-between overflow-y-auto ' + (isToday ? 'border-indigo-500 bg-indigo-50/10' : 'border-gray-100 dark:border-neutral-800') + (isPayDay ? ' bg-yellow-50/10' : '')}>
                  <div className="flex justify-between items-center">
                    <span className={'text-xs font-bold ' + (new Date(year, month - 1, d).getDay() === 0 ? 'text-red-500' : new Date(year, month - 1, d).getDay() === 6 ? 'text-blue-500' : 'text-gray-700 dark:text-gray-300')}>
                      {d}
                    </span>
                    {isPayDay && <span className="text-[10px] bg-yellow-100 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-400 px-1 rounded font-bold">급여일</span>}
                  </div>

                  <div className="flex-1 mt-1 space-y-0.5 overflow-y-auto">
                    {dayPayrolls.map(p => (
                      <div
                        key={p.id}
                        onClick={() => { setSelectedPayroll(p); setPayStubInitialEdit(false); setShowPayStubViewer(true); }}
                        className={'px-1 py-0.5 rounded text-[9px] truncate cursor-pointer hover:opacity-80 transition font-bold ' + (p.status === 'PAID' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800')}
                      >
                        {p.status === 'PAID' ? '✅' : '⚠️'} {p.employee_name} ({Math.floor(p.net_pay / 10000)}만)
                      </div>
                    ))}

                    {activePartTimes.map(p => (
                      <div
                        key={p.id}
                        onClick={() => { setSelectedPayroll(p); setPayStubInitialEdit(false); setShowPayStubViewer(true); }}
                        className={'px-1 py-0.5 rounded text-[8px] truncate cursor-pointer hover:opacity-80 transition font-medium ' + (p.work_type === '알바' ? 'bg-orange-100 text-orange-800 border-l-2 border-orange-500' : 'bg-purple-100 text-purple-800 border-l-2 border-purple-500')}
                      >
                        🚧 {p.employee_name} ({p.work_type === '알바' ? '알바' : '프리'})
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          {/* 지점별 조회 필터 체크박스 (달력 하단 배치) */}
          <div className="flex flex-wrap items-center gap-4 bg-gray-50 dark:bg-neutral-800/40 p-3 rounded-lg border border-gray-100 dark:border-neutral-800">
            <span className="text-xs font-bold text-gray-500">지점별 필터:</span>
            <div className="flex flex-wrap items-center gap-3">
              {uniqueBranches.map(b => (
                <label key={b} className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={checkedBranches.includes(b)}
                    onChange={() => {
                      setCheckedBranches(prev => 
                        prev.includes(b) ? prev.filter(x => x !== b) : [...prev, b]
                      );
                    }}
                    className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>{b}</span>
                </label>
              ))}
            </div>
            <span className="text-[10px] text-gray-400 ml-auto">
              * 체크 해제된 지점 직원의 급여 일정 및 작업 기간은 달력에서 숨겨집니다.
            </span>
          </div>
        </div>

        {/* 지점별 테이블 섹션 */}
        {visibleBranches.map(branch => {
          const branchStaffRows = filteredRows.filter(r => r.branch === branch);
          const totalPaidNet = branchStaffRows.filter(r => r.status === 'PAID').reduce((sum, r) => sum + (r.net_pay || 0), 0);
          const workTypes = ['근무자', '알바', '프리랜서', '퇴직자'];

          return (
            <BranchSection key={branch} branch={branch} count={branchStaffRows.length}>
              {branchStaffRows.length > 0 && totalPaidNet > 0 && (
                <div className="px-4 py-2 bg-indigo-50 dark:bg-indigo-900/10 border-b dark:border-neutral-800 text-sm text-indigo-700 dark:text-indigo-300 font-semibold">
                  이 지점 지급완료 합계: {totalPaidNet.toLocaleString()}원
                </div>
              )}
              <div className="p-4 space-y-6">
                {branchStaffRows.length === 0 ? (
                  <div className="py-6 text-center text-gray-400">선택된 필터 기준 이 지점의 급여 대상 직원이나 명세가 없습니다.</div>
                ) : (
                  workTypes.map(wt => {
                    const typeRows = branchStaffRows.filter(r => r.work_type === wt);
                    if (typeRows.length === 0) return null;
                    return (
                      <div key={wt} className="space-y-2">
                        <h4 className="font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-2">
                          <span className="w-1.5 h-4 bg-indigo-500 rounded-full"></span>
                          {wt} <span className="text-xs text-gray-400 font-normal">({typeRows.length})</span>
                        </h4>
                        <div className="border border-gray-100 dark:border-neutral-800 rounded-lg overflow-hidden font-medium">
                          <table className="w-full text-sm">
                            <thead className="bg-gray-50 dark:bg-neutral-800 text-xs uppercase text-gray-500">
                              <tr>
                                <th className="px-4 py-2 text-left">이름</th>
                                <th className="px-4 py-2 text-center">상태</th>
                                <th className="px-4 py-2 text-right">기본급</th>
                                <th className="px-4 py-2 text-right">성과/수당</th>
                                <th className="px-4 py-2 text-right">공제액</th>
                                <th className="px-4 py-2 text-right">실수령액</th>
                                <th className="px-4 py-2 text-center">비고 (구분)</th>
                                <th className="px-4 py-2 text-center">액션</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100 dark:divide-neutral-800">
                              {typeRows.map(p => (
                                <tr key={p.id} className="hover:bg-gray-50 dark:hover:bg-neutral-800/50">
                                  <td className="px-4 py-2 font-medium">
                                    {p.employee_name} <span className="text-xs text-gray-400">{p.rank}</span>
                                  </td>
                                  <td className="px-4 py-2 text-center">
                                    {p.isCalculated ? (
                                      <span className="px-1.5 py-0.5 bg-yellow-100 text-yellow-800 text-[10px] rounded font-semibold">자동추천(미확정)</span>
                                    ) : (
                                      <span className="px-1.5 py-0.5 bg-blue-100 text-blue-800 text-[10px] rounded font-semibold font-bold">저장됨</span>
                                    )}
                                  </td>
                                  <td className="px-4 py-2 text-right">{p.base_salary?.toLocaleString()}원</td>
                                  <td className="px-4 py-2 text-right text-blue-600 font-semibold font-bold">+{p.bonus?.toLocaleString()}원</td>
                                  <td className="px-4 py-2 text-right text-red-500">-{p.deduction?.toLocaleString()}원</td>
                                  <td className="px-4 py-2 text-right font-bold text-indigo-600 font-bold">{p.net_pay?.toLocaleString()}원</td>
                                  <td className="px-4 py-2 text-center text-xs text-gray-400 truncate max-w-[120px]" title={p.memo}>{p.memo}</td>
                                  <td className="px-4 py-2 text-center flex items-center justify-center gap-1.5">
                                    <button onClick={() => { setSelectedPayroll(p); setPayStubInitialEdit(false); setShowPayStubViewer(true); }} className="px-2.5 py-1 bg-blue-50 text-blue-600 border border-blue-200 hover:bg-blue-100 rounded text-xs font-semibold transition shadow-sm font-semibold">명세서</button>
                                    {canViewAllPayroll && !p.isCalculated && (
                                      <button onClick={() => handleTogglePaid(p.id, p.status)} className={'px-2.5 py-1 rounded text-xs font-semibold hover:opacity-80 transition shadow-sm ' + (p.status === 'PAID' ? 'bg-green-100 text-green-700 border border-green-200' : 'bg-gray-100 text-gray-500 border border-gray-200')}>{p.status === 'PAID' ? '지급완료' : '미지급'}</button>
                                    )}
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
        })}

        {/* 도움말 박스 */}
        <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-5 shadow-sm space-y-3 mt-6">
          <div className="flex items-center gap-2 font-bold text-gray-800 dark:text-gray-100">
            <span className="text-xl">💡</span>
            <h3>급여 관리 및 명세서 직접 수정 도움말</h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-gray-600 dark:text-gray-400 leading-relaxed font-semibold">
            <div className="space-y-1.5">
              <p className="font-semibold text-gray-800 dark:text-gray-200">1. 자동 급여 명세 및 추천 시스템</p>
              <ul className="list-disc list-inside pl-1 space-y-0.5">
                <li><b>매달 모든 임직원(근무자)이 목록에 자동 등록</b>됩니다. 귀속월을 선택하면 전월 기본급 정보가 자동 이월(추천)되어 대기합니다.</li>
                <li>한 달 동안 직원들이 야근이나 휴일 근무를 통해 출퇴근 시계를 기록(근태)했다면, <b>시간 외 각종 수당이 자동으로 분석되어 실시간 성과/수당 및 4대보험 공제에 자동 반영</b>됩니다.</li>
                <li>매니저는 <b>[명세서]</b>를 눌러 내용을 최종 확인한 후 저장하면 바로 세무 신고용 명세서가 생성됩니다.</li>
              </ul>
            </div>
            <div className="space-y-1.5">
              <p className="font-semibold text-gray-800 dark:text-gray-200">2. 알바 및 프리랜서 수당 등록</p>
              <ul className="list-disc list-inside pl-1 space-y-0.5">
                <li>우측 상단의 <b>[알바/프리랜서 수당 등록]</b> 버튼을 누르면 알바/프리랜서 전용 기입 창이 열립니다.</li>
                <li>근무한 날짜 수(일수)나 근무 시간을 입력하고 일당/시급을 입력하면 <b>3.3% 프리랜서 원천징수나 4대보험 세금이 자동 공제</b>되어 명세로 바로 등록됩니다.</li>
              </ul>
            </div>
          </div>
        </div>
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
              <option value="">전 지점 (달력 합산)</option>
              {uniqueBranches.map(b => <option key={b} value={b}>{b}</option>)}
            </select>
          )}
          <input type="month" value={leaveMonth} onChange={e => setLeaveMonth(e.target.value)} className="px-3 py-1.5 border border-gray-300 dark:border-neutral-700 rounded-md text-sm bg-transparent ml-auto" />
        </div>

        {/* 달력 */}
        <div className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 p-4">
          <h3 className="font-semibold text-gray-800 dark:text-gray-200 mb-3">휴가 일정 달력</h3>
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
          <h3 className="font-semibold text-gray-800 dark:text-gray-200">이번 달 휴가 신청 내역 (지점별)</h3>
          {visibleBranches.map(branch => {
            const rows = leaves.filter(l => l.start_date.startsWith(leaveMonth) && l.branch === branch);
            return (
              <BranchSection key={branch} branch={branch} count={rows.length}>
                <ul className="divide-y divide-gray-100 dark:divide-neutral-800">
                  {rows.length === 0
                    ? <li className="py-4 text-center text-sm text-gray-400">이 지점의 신청 내역이 없습니다.</li>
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


  // ── 급여대장 뷰어, 편집, 인쇄 및 XLSX 다운로드 연동 모달 ──
  const renderLedgerModal = () => {
    const selectedBranch = ledgerBranch || '본사';
    const isStaffType = ledgerType === 'staff';

    // 1. 해당 지점의 대상 목록 필터링
    const targetBranchPayrolls = payrolls.filter(p => {
      const pBranch = p.branch || '본사';
      if (selectedBranch !== 'HQ' && selectedBranch !== '' && pBranch !== selectedBranch) return false;
      return true;
    });

    // 2. 대장 유형별 필터링
    // 직원용: Payrolls 중 work_type이 알바/프리랜서가 아닌 인원 또는 Users의 role === staff && work_type === '근무자'
    // 알바/프리: Payrolls 중 work_type === '알바' || '프리랜서' 또는 직접 입력된 가상 ID(ext-*)
    const filteredByLedgerType = targetBranchPayrolls.filter(p => {
      // Find matching staff member to check work_type
      const staffInfo = allStaff.find(s => s.uid === p.employee_uid);
      const workType = staffInfo?.work_type || (p.employee_uid?.startsWith('ext-') ? '알바' : '근무자');
      
      if (isStaffType) {
        return workType === '근무자' || workType === '직원';
      } else {
        return workType === '알바' || workType === '프리랜서' || workType === '퇴직자';
      }
    });

    // 3. 체크박스 선택자 관리 (모달 오픈 시 또는 변경 시 초기화)
    const toggleMember = (uid: string) => {
      setLedgerSelectedMembers(prev => ({
        ...prev,
        [uid]: prev[uid] === false ? true : false
      }));
    };

    const toggleAllMembers = (checked: boolean) => {
      const newSelections: Record<string, boolean> = {};
      filteredByLedgerType.forEach(p => {
        newSelections[p.id] = checked;
      });
      setLedgerSelectedMembers(newSelections);
    };

    // 실질적으로 대장에 출력될 체크된 인원들
    const checkedRows = filteredByLedgerType.filter(p => ledgerSelectedMembers[p.id] !== false);

    // 인라인 편집 이벤트 핸들러
    const handleCellChange = (docId: string, field: string, value: number) => {
      setLedgerEdits(prev => {
        const rowEdits = prev[docId] || {};
        const updatedRow = { ...rowEdits, [field]: value };
        return { ...prev, [docId]: updatedRow };
      });
    };

    // DB에 일괄 저장
    const handleSaveLedgerEdits = async () => {
      try {
        const promises = Object.keys(ledgerEdits).map(async (docId) => {
          const edits = ledgerEdits[docId];
          const original = payrolls.find(p => p.id === docId);
          if (!original) return;

          // Merge live edits
          const base_salary = edits.base_salary !== undefined ? edits.base_salary : (original.base_salary || 0);
          const bonus = edits.bonus !== undefined ? edits.bonus : (original.bonus || 0);
          const meals = edits.meals !== undefined ? edits.meals : (original.meals || 0);
          const car_allowance = edits.car_allowance !== undefined ? edits.car_allowance : (original.car_allowance || 0);
          const child_allowance = edits.child_allowance !== undefined ? edits.child_allowance : (original.child_allowance || 0);
          const tenure_allowance = edits.tenure_allowance !== undefined ? edits.tenure_allowance : (original.tenure_allowance || 0);
          const other_allowance = edits.other_allowance !== undefined ? edits.other_allowance : (original.other_allowance || 0);

          const pension = edits.pension !== undefined ? edits.pension : (original.pension || 0);
          const health = edits.health !== undefined ? edits.health : (original.health || 0);
          const long_term_care = edits.long_term_care !== undefined ? edits.long_term_care : (original.long_term_care || 0);
          const employment = edits.employment !== undefined ? edits.employment : (original.employment || 0);
          const income_tax = edits.income_tax !== undefined ? edits.income_tax : (original.income_tax || 0);
          const local_tax = edits.local_tax !== undefined ? edits.local_tax : (original.local_tax || 0);
          const other_deduction = edits.other_deduction !== undefined ? edits.other_deduction : (original.other_deduction || 0);

          const total_working_hours = edits.total_working_hours !== undefined ? edits.total_working_hours : (original.total_working_hours || 0);
          const working_days = edits.working_days !== undefined ? edits.working_days : (original.working_days || 0);
          const wage_rate = edits.wage_rate !== undefined ? edits.wage_rate : (original.wage_rate || 0);

          const totalPayable = base_salary + bonus + meals + car_allowance + child_allowance + tenure_allowance + other_allowance;
          const totalDeductions = pension + health + long_term_care + employment + income_tax + local_tax + other_deduction;
          const net_pay = totalPayable - totalDeductions;

          const docRef = doc(db, "Companies", appUser!.company_code, "Payrolls", docId);
          await updateDoc(docRef, {
            base_salary, bonus, meals, car_allowance, child_allowance, tenure_allowance, other_allowance,
            pension, health, long_term_care, employment, income_tax, local_tax, other_deduction,
            total_working_hours, working_days, wage_rate, net_pay,
            deduction: totalDeductions
          });
        });

        await Promise.all(promises);
        toast.success("급여대장 변경 내용이 데이터베이스에 저장되었습니다.");
        setLedgerEdits({});
        loadAll();
      } catch (e) {
        toast.error("저장 중 오류가 발생했습니다.");
      }
    };

    // XLSX 다운로드 연동
    const handleExcelDownload = () => {
      if (checkedRows.length === 0) {
        toast.error("다운로드할 인원이 선택되지 않았습니다.");
        return;
      }

      const headers = isStaffType ? [
        ["No", "부서", "성명", "기본급", "식대", "차량유지비", "보육수당", "근속수당", "상여금", "기타수당", "지급합계", "국민연금", "건강보험", "장기요양보험", "고용보험", "소득세", "지방소득세", "기타공제", "공제합계", "실지급액"]
      ] : [
        ["No", "입사일자", "소속", "성명", "생년월일", "시급", "근무일수", "근무시간", "기본급여", "합계", "공제액", "실지급액"]
      ];

      const dataRows = checkedRows.map((p, idx) => {
        const edits = ledgerEdits[p.id] || {};
        const getValue = (f: string) => edits[f] !== undefined ? edits[f] : (p[f] || 0);

        if (isStaffType) {
          const base = getValue('base_salary');
          const bonus = getValue('bonus');
          const meals = getValue('meals');
          const car = getValue('car_allowance');
          const child = getValue('child_allowance');
          const tenure = getValue('tenure_allowance');
          const other = getValue('other_allowance');
          
          const pension = getValue('pension');
          const health = getValue('health');
          const care = getValue('long_term_care');
          const employ = getValue('employment');
          const incTax = getValue('income_tax');
          const locTax = getValue('local_tax');
          const otherDed = getValue('other_deduction');

          const sumPay = base + bonus + meals + car + child + tenure + other;
          const sumDed = pension + health + care + employ + incTax + locTax + otherDed;
          const net = sumPay - sumDed;

          return [
            idx + 1, p.branch || '본사', p.employee_name,
            base, meals, car, child, tenure, bonus, other, sumPay,
            pension, health, care, employ, incTax, locTax, otherDed, sumDed, net
          ];
        } else {
          const wage = getValue('wage_rate');
          const days = getValue('working_days');
          const hours = getValue('total_working_hours');
          const base = getValue('base_salary');
          const bonus = getValue('bonus');
          const deduction = getValue('deduction');
          const sumPay = base + bonus;
          const net = sumPay - deduction;

          return [
            idx + 1, p.joined_date || '', p.branch || '본사', p.employee_name, p.birth_date || '',
            wage, days, hours, base, sumPay, deduction, net
          ];
        }
      });

      // 합계행 계산
      if (isStaffType) {
        const totals = Array(20).fill(0);
        dataRows.forEach(row => {
          for (let i = 3; i < 20; i++) totals[i] += Number(row[i]) || 0;
        });
        const totalRow = ["합계", "", ""];
        for (let i = 3; i < 20; i++) totalRow.push(totals[i]);
        dataRows.push(totalRow);
      } else {
        const totals = Array(12).fill(0);
        dataRows.forEach(row => {
          for (let i = 5; i < 12; i++) totals[i] += Number(row[i]) || 0;
        });
        const totalRow = ["합계", "", "", "", ""];
        for (let i = 5; i < 12; i++) totalRow.push(totals[i]);
        dataRows.push(totalRow);
      }

      const ws = XLSX.utils.aoa_to_sheet([...headers, ...dataRows]);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "급여대장");
      
      const fileName = isStaffType ? `직원_급여대장_${payrollFilterMonth}.xlsx` : `알바_프리랜서_급여대장_${payrollFilterMonth}.xlsx`;
      XLSX.writeFile(wb, fileName);
      toast.success("급여대장 엑셀 파일이 성공적으로 생성되었습니다.");
    };

    // 합계 렌더 계산
    let colSums: Record<string, number> = {};
    if (isStaffType) {
      colSums = { base: 0, meals: 0, car: 0, child: 0, tenure: 0, bonus: 0, other: 0, paySum: 0, pension: 0, health: 0, care: 0, employ: 0, incTax: 0, locTax: 0, otherDed: 0, dedSum: 0, net: 0 };
      checkedRows.forEach(p => {
        const edits = ledgerEdits[p.id] || {};
        const getValue = (f: string) => edits[f] !== undefined ? edits[f] : (p[f] || 0);

        const base = getValue('base_salary');
        const meals = getValue('meals');
        const car = getValue('car_allowance');
        const child = getValue('child_allowance');
        const tenure = getValue('tenure_allowance');
        const bonus = getValue('bonus');
        const other = getValue('other_allowance');
        const paySum = base + meals + car + child + tenure + bonus + other;

        const pension = getValue('pension');
        const health = getValue('health');
        const care = getValue('long_term_care');
        const employ = getValue('employment');
        const incTax = getValue('income_tax');
        const locTax = getValue('local_tax');
        const otherDed = getValue('other_deduction');
        const dedSum = pension + health + care + employ + incTax + locTax + otherDed;
        const net = paySum - dedSum;

        colSums.base += base;
        colSums.meals += meals;
        colSums.car += car;
        colSums.child += child;
        colSums.tenure += tenure;
        colSums.bonus += bonus;
        colSums.other += other;
        colSums.paySum += paySum;

        colSums.pension += pension;
        colSums.health += health;
        colSums.care += care;
        colSums.employ += employ;
        colSums.incTax += incTax;
        colSums.locTax += locTax;
        colSums.otherDed += otherDed;
        colSums.dedSum += dedSum;
        colSums.net += net;
      });
    } else {
      colSums = { wage: 0, days: 0, hours: 0, base: 0, paySum: 0, deduction: 0, net: 0 };
      checkedRows.forEach(p => {
        const edits = ledgerEdits[p.id] || {};
        const getValue = (f: string) => edits[f] !== undefined ? edits[f] : (p[f] || 0);

        const wage = getValue('wage_rate');
        const days = getValue('working_days');
        const hours = getValue('total_working_hours');
        const base = getValue('base_salary');
        const bonus = getValue('bonus');
        const deduction = getValue('deduction');
        const paySum = base + bonus;
        const net = paySum - deduction;

        colSums.wage += wage;
        colSums.days += days;
        colSums.hours += hours;
        colSums.base += base;
        colSums.paySum += paySum;
        colSums.deduction += deduction;
        colSums.net += net;
      });
    }

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-2 bg-black/60 backdrop-blur-sm">
        <div className="bg-white dark:bg-neutral-900 rounded-2xl w-full max-w-[96vw] shadow-2xl flex flex-col max-h-[96vh] text-neutral-800 dark:text-neutral-200">
          
          {/* 모달 헤더 (화면 출력용) */}
          <div className="flex items-center justify-between p-4 border-b dark:border-neutral-800 print:hidden shrink-0">
            <div className="flex items-center gap-3">
              <h3 className="text-lg font-bold flex items-center gap-2">
                📋 지점별 급여대장 편집 &amp; 출력
              </h3>
              <span className="text-xs text-neutral-500 font-semibold">(귀속월: {payrollFilterMonth})</span>
            </div>
            <button onClick={() => setShowLedgerModal(false)} className="p-1 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full">
              <X className="w-5 h-5 text-neutral-400" />
            </button>
          </div>

          {/* 인쇄 전용 CSS 스타일 인젝션 */}
          <style dangerouslySetInnerHTML={{ __html: `
            @media print {
              body * {
                visibility: hidden;
              }
              #printable-ledger-area, #printable-ledger-area * {
                visibility: visible;
              }
              #printable-ledger-area {
                position: absolute;
                left: 0;
                top: 0;
                width: 297mm; /* A4 가로 */
                margin: 0;
                padding: 10mm;
              }
              .print\\:hidden {
                display: none !important;
              }
            }
          `}} />

          {/* 모달 컨트롤 바 (인쇄에서 제외) */}
          <div className="p-4 bg-neutral-50 dark:bg-neutral-950 border-b dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3 print:hidden shrink-0">
            <div className="flex items-center gap-2.5">
              
              {/* 지점 선택 */}
              <select 
                value={ledgerBranch}
                onChange={e => { setLedgerBranch(e.target.value); setLedgerEdits({}); }}
                className="px-3 py-1.5 border border-neutral-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-900 font-semibold"
              >
                <option value="">전 지점 통합 대장</option>
                {uniqueBranches.map(b => <option key={b} value={b}>{b}</option>)}
              </select>

              {/* 대장 구분 */}
              <div className="flex bg-neutral-200 dark:bg-neutral-800 p-0.5 rounded-lg border dark:border-neutral-700">
                <button 
                  onClick={() => { setLedgerType('staff'); setLedgerEdits({}); }}
                  className={`px-3 py-1 text-xs font-bold rounded-md transition ${isStaffType ? 'bg-white dark:bg-neutral-700 shadow-sm text-indigo-600 dark:text-white' : 'text-neutral-500'}`}
                >
                  임직원 급여대장
                </button>
                <button 
                  onClick={() => { setLedgerType('parttime'); setLedgerEdits({}); }}
                  className={`px-3 py-1 text-xs font-bold rounded-md transition ${!isStaffType ? 'bg-white dark:bg-neutral-700 shadow-sm text-indigo-600 dark:text-white' : 'text-neutral-500'}`}
                >
                  아르바이트 급여대장
                </button>
              </div>
            </div>

            {/* 기능 버튼들 */}
            <div className="flex items-center gap-2">
              <button 
                onClick={handleSaveLedgerEdits}
                className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-lg transition shadow-sm"
              >
                💾 수정사항 저장
              </button>
              <button 
                onClick={handleExcelDownload}
                className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg transition shadow-sm"
              >
                📥 엑셀 다운로드
              </button>
              <button 
                onClick={() => window.print()}
                className="px-4 py-1.5 bg-neutral-700 hover:bg-neutral-800 text-white font-bold text-xs rounded-lg transition shadow-sm"
              >
                🖨️ 대장 인쇄 / PDF
              </button>
            </div>
          </div>

          {/* 대상자 체크박스 선택바 */}
          <div className="px-5 py-3 border-b dark:border-neutral-800 flex items-center flex-wrap gap-2 print:hidden shrink-0">
            <span className="text-xs font-bold text-neutral-500 mr-2">대상 선택:</span>
            <label className="flex items-center gap-1.5 text-xs font-bold text-neutral-600 dark:text-neutral-300 mr-4 cursor-pointer">
              <input 
                type="checkbox" 
                checked={checkedRows.length === filteredByLedgerType.length}
                onChange={e => toggleAllMembers(e.target.checked)}
                className="rounded text-indigo-600"
              />
              전체 선택
            </label>
            {filteredByLedgerType.map(p => (
              <label key={p.id} className="flex items-center gap-1 text-xs font-medium text-neutral-700 dark:text-neutral-400 bg-neutral-100 dark:bg-neutral-800 px-2 py-0.5 rounded-full cursor-pointer hover:bg-neutral-200">
                <input 
                  type="checkbox"
                  checked={ledgerSelectedMembers[p.id] !== false}
                  onChange={() => toggleMember(p.id)}
                  className="rounded text-indigo-600 scale-90"
                />
                {p.employee_name}
              </label>
            ))}
          </div>

          {/* 실제 인쇄 영역 및 스크롤 영역 */}
          <div className="flex-1 overflow-auto p-6" id="printable-ledger-area">
            
            {/* 결재 서명란 및 타이틀 */}
            <div className="flex justify-between items-start mb-6">
              <div className="flex flex-col">
                <h1 className="text-2xl font-bold tracking-wider text-black dark:text-white">
                  {payrollFilterMonth.split('-')[0]}년 {payrollFilterMonth.split('-')[1]}월 {isStaffType ? '급여대장' : '아르바이트 급여대장'}
                </h1>
                <span className="text-xs text-neutral-500 font-medium mt-1">지점: {selectedBranch === 'HQ' ? '본사 (HQ)' : selectedBranch || '전체 지점'}</span>
              </div>
              
              {/* 결재란 표 (우측 상단) */}
              <table className="border-collapse border border-neutral-400 text-center text-xs w-[240px]">
                <tbody>
                  <tr>
                    <td rowSpan={2} className="border border-neutral-400 bg-neutral-50 text-neutral-600 font-semibold px-2 py-4 w-[40px]">결<br/>재</td>
                    <td className="border border-neutral-400 bg-neutral-50 text-neutral-600 font-medium py-1">담 당</td>
                    <td className="border border-neutral-400 bg-neutral-50 text-neutral-600 font-medium py-1">검 토</td>
                    <td className="border border-neutral-400 bg-neutral-50 text-neutral-600 font-medium py-1">승 인</td>
                  </tr>
                  <tr>
                    <td className="border border-neutral-400 h-[45px] py-1"></td>
                    <td className="border border-neutral-400 h-[45px] py-1"></td>
                    <td className="border border-neutral-400 h-[45px] py-1"></td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* 대장 양식 테이블 */}
            {checkedRows.length === 0 ? (
              <div className="text-center py-12 text-neutral-400 text-sm font-semibold">
                선택된 급여 대상자가 없습니다. 지점 및 체크박스 필터를 확인해 주세요.
              </div>
            ) : isStaffType ? (
              
              // 1. 임직원 급여대장 양식
              <div className="overflow-x-auto">
                <table className="w-full text-[11px] border-collapse border border-neutral-300 whitespace-nowrap text-left">
                  <thead className="bg-neutral-50 dark:bg-neutral-950 text-neutral-700 dark:text-neutral-300 font-semibold">
                    <tr className="text-center">
                      <th rowSpan={2} className="border border-neutral-300 px-1 py-2 text-center w-[30px]">NO</th>
                      <th rowSpan={2} className="border border-neutral-300 px-2 py-2">부서</th>
                      <th rowSpan={2} className="border border-neutral-300 px-2 py-2">성명</th>
                      <th colSpan={8} className="border border-neutral-300 px-2 py-1 text-center bg-indigo-50/50 dark:bg-indigo-950/20">지 급 항 목</th>
                      <th colSpan={8} className="border border-neutral-300 px-2 py-1 text-center bg-red-50/50 dark:bg-red-950/20">공 제 항 목</th>
                      <th rowSpan={2} className="border border-neutral-300 px-2 py-2 text-right">실지급액</th>
                    </tr>
                    <tr className="text-right">
                      <th className="border border-neutral-300 px-2 py-1 font-semibold">기본급</th>
                      <th className="border border-neutral-300 px-2 py-1 font-semibold">식대</th>
                      <th className="border border-neutral-300 px-2 py-1 font-semibold">차량유지비</th>
                      <th className="border border-neutral-300 px-2 py-1 font-semibold">보육수당</th>
                      <th className="border border-neutral-300 px-2 py-1 font-semibold">근속수당</th>
                      <th className="border border-neutral-300 px-2 py-1 font-semibold">상여금</th>
                      <th className="border border-neutral-300 px-2 py-1 font-semibold">기타수당</th>
                      <th className="border border-neutral-300 px-2 py-1 font-bold text-center bg-indigo-50/50 dark:bg-indigo-950/20">지급합계</th>
                      <th className="border border-neutral-300 px-2 py-1 font-semibold">국민연금</th>
                      <th className="border border-neutral-300 px-2 py-1 font-semibold">건강보험</th>
                      <th className="border border-neutral-300 px-2 py-1 font-semibold">장기요양</th>
                      <th className="border border-neutral-300 px-2 py-1 font-semibold">고용보험</th>
                      <th className="border border-neutral-300 px-2 py-1 font-semibold">소득세</th>
                      <th className="border border-neutral-300 px-2 py-1 font-semibold">지방소득세</th>
                      <th className="border border-neutral-300 px-2 py-1 font-semibold">기타공제</th>
                      <th className="border border-neutral-300 px-2 py-1 font-bold text-center bg-red-50/50 dark:bg-red-950/20">공제합계</th>
                    </tr>
                  </thead>
                  <tbody>
                    {checkedRows.map((p, idx) => {
                      const edits = ledgerEdits[p.id] || {};
                      const getValue = (f: string) => edits[f] !== undefined ? edits[f] : (p[f] || 0);

                      const base = getValue('base_salary');
                      const meals = getValue('meals');
                      const car = getValue('car_allowance');
                      const child = getValue('child_allowance');
                      const tenure = getValue('tenure_allowance');
                      const bonus = getValue('bonus');
                      const other = getValue('other_allowance');
                      const sumPay = base + meals + car + child + tenure + bonus + other;

                      const pension = getValue('pension');
                      const health = getValue('health');
                      const care = getValue('long_term_care');
                      const employ = getValue('employment');
                      const incTax = getValue('income_tax');
                      const locTax = getValue('local_tax');
                      const otherDed = getValue('other_deduction');
                      const sumDed = pension + health + care + employ + incTax + locTax + otherDed;
                      const net = sumPay - sumDed;

                      const editableInput = (field: string, val: number) => (
                        <input 
                          type="number" 
                          value={val || ''}
                          placeholder="0"
                          onChange={e => handleCellChange(p.id, field, Number(e.target.value) || 0)}
                          className="w-[70px] text-right bg-transparent border-0 border-b border-dashed border-neutral-200 hover:border-neutral-400 focus:border-indigo-500 focus:outline-none px-0.5"
                        />
                      );

                      return (
                        <tr key={p.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40 text-neutral-800 dark:text-neutral-300">
                          <td className="border border-neutral-200 px-1 py-1 text-center font-bold">{idx + 1}</td>
                          <td className="border border-neutral-200 px-2 py-1">{p.branch || '본사'}</td>
                          <td className="border border-neutral-200 px-2 py-1 font-semibold">{p.employee_name}</td>
                          
                          {/* 지급항목 */}
                          <td className="border border-neutral-200 px-1 py-0.5 text-right">{editableInput('base_salary', base)}</td>
                          <td className="border border-neutral-200 px-1 py-0.5 text-right">{editableInput('meals', meals)}</td>
                          <td className="border border-neutral-200 px-1 py-0.5 text-right">{editableInput('car_allowance', car)}</td>
                          <td className="border border-neutral-200 px-1 py-0.5 text-right">{editableInput('child_allowance', child)}</td>
                          <td className="border border-neutral-200 px-1 py-0.5 text-right">{editableInput('tenure_allowance', tenure)}</td>
                          <td className="border border-neutral-200 px-1 py-0.5 text-right">{editableInput('bonus', bonus)}</td>
                          <td className="border border-neutral-200 px-1 py-0.5 text-right">{editableInput('other_allowance', other)}</td>
                          <td className="border border-neutral-200 px-2 py-1 text-right font-bold bg-indigo-50/30 dark:bg-indigo-950/10 text-indigo-600 dark:text-indigo-400">{sumPay.toLocaleString()}</td>
                          
                          {/* 공제항목 */}
                          <td className="border border-neutral-200 px-1 py-0.5 text-right">{editableInput('pension', pension)}</td>
                          <td className="border border-neutral-200 px-1 py-0.5 text-right">{editableInput('health', health)}</td>
                          <td className="border border-neutral-200 px-1 py-0.5 text-right">{editableInput('long_term_care', care)}</td>
                          <td className="border border-neutral-200 px-1 py-0.5 text-right">{editableInput('employment', employ)}</td>
                          <td className="border border-neutral-200 px-1 py-0.5 text-right">{editableInput('income_tax', incTax)}</td>
                          <td className="border border-neutral-200 px-1 py-0.5 text-right">{editableInput('local_tax', locTax)}</td>
                          <td className="border border-neutral-200 px-1 py-0.5 text-right">{editableInput('other_deduction', otherDed)}</td>
                          <td className="border border-neutral-200 px-2 py-1 text-right font-bold bg-red-50/30 dark:bg-red-950/10 text-red-500">{sumDed.toLocaleString()}</td>
                          
                          <td className="border border-neutral-200 px-2 py-1 text-right font-bold text-neutral-900 dark:text-white bg-neutral-100/50 dark:bg-neutral-800">{net.toLocaleString()}</td>
                        </tr>
                      );
                    })}
                    
                    {/* 합계행 */}
                    <tr className="bg-neutral-50 dark:bg-neutral-950 font-bold text-neutral-900 dark:text-white text-right">
                      <td colSpan={3} className="border border-neutral-300 px-2 py-2 text-center bg-neutral-100 dark:bg-neutral-900">합 계</td>
                      <td className="border border-neutral-200 px-2 py-2">{colSums.base.toLocaleString()}</td>
                      <td className="border border-neutral-200 px-2 py-2">{colSums.meals.toLocaleString()}</td>
                      <td className="border border-neutral-200 px-2 py-2">{colSums.car.toLocaleString()}</td>
                      <td className="border border-neutral-200 px-2 py-2">{colSums.child.toLocaleString()}</td>
                      <td className="border border-neutral-200 px-2 py-2">{colSums.tenure.toLocaleString()}</td>
                      <td className="border border-neutral-200 px-2 py-2">{colSums.bonus.toLocaleString()}</td>
                      <td className="border border-neutral-200 px-2 py-2">{colSums.other.toLocaleString()}</td>
                      <td className="border border-neutral-200 px-2 py-2 text-indigo-600 dark:text-indigo-400 bg-indigo-50/40 dark:bg-indigo-950/20">{colSums.paySum.toLocaleString()}</td>
                      
                      <td className="border border-neutral-200 px-2 py-2">{colSums.pension.toLocaleString()}</td>
                      <td className="border border-neutral-200 px-2 py-2">{colSums.health.toLocaleString()}</td>
                      <td className="border border-neutral-200 px-2 py-2">{colSums.care.toLocaleString()}</td>
                      <td className="border border-neutral-200 px-2 py-2">{colSums.employ.toLocaleString()}</td>
                      <td className="border border-neutral-200 px-2 py-2">{colSums.incTax.toLocaleString()}</td>
                      <td className="border border-neutral-200 px-2 py-2">{colSums.locTax.toLocaleString()}</td>
                      <td className="border border-neutral-200 px-2 py-2">{colSums.otherDed.toLocaleString()}</td>
                      <td className="border border-neutral-200 px-2 py-2 text-red-500 bg-red-50/40 dark:bg-red-950/20">{colSums.dedSum.toLocaleString()}</td>
                      
                      <td className="border border-neutral-300 px-2 py-2 text-indigo-600 dark:text-indigo-400 bg-neutral-200/50 dark:bg-neutral-800">{colSums.net.toLocaleString()}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : (
              
              // 2. 아르바이트/프리랜서 급여대장 양식
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse border border-neutral-300 whitespace-nowrap text-left">
                  <thead className="bg-neutral-50 dark:bg-neutral-950 text-neutral-700 dark:text-neutral-300 font-bold text-center">
                    <tr>
                      <th className="border border-neutral-300 px-2 py-3 w-[40px]">No</th>
                      <th className="border border-neutral-300 px-2 py-3">입사일자</th>
                      <th className="border border-neutral-300 px-2 py-3">소속</th>
                      <th className="border border-neutral-300 px-2 py-3">성명</th>
                      <th className="border border-neutral-300 px-2 py-3">생년월일</th>
                      <th className="border border-neutral-300 px-2 py-3 text-right">시급</th>
                      <th className="border border-neutral-300 px-2 py-3 text-center bg-indigo-50/30">근무일수</th>
                      <th className="border border-neutral-300 px-2 py-3 text-center bg-indigo-50/30">근무시간</th>
                      <th className="border border-neutral-300 px-2 py-3 text-right">기본급여</th>
                      <th className="border border-neutral-300 px-2 py-3 text-right">합계</th>
                      <th className="border border-neutral-300 px-2 py-3 text-right text-red-500">공제액</th>
                      <th className="border border-neutral-300 px-2 py-3 text-right">실지급액</th>
                    </tr>
                  </thead>
                  <tbody>
                    {checkedRows.map((p, idx) => {
                      const edits = ledgerEdits[p.id] || {};
                      const getValue = (f: string) => edits[f] !== undefined ? edits[f] : (p[f] || 0);

                      const wage = getValue('wage_rate');
                      const days = getValue('working_days');
                      const hours = getValue('total_working_hours');
                      const base = getValue('base_salary');
                      const bonus = getValue('bonus');
                      const deduction = getValue('deduction');
                      const sumPay = base + bonus;
                      const net = sumPay - deduction;

                      const editableInput = (field: string, val: number, w = "w-[80px]") => (
                        <input 
                          type="number" 
                          value={val || ''}
                          placeholder="0"
                          onChange={e => handleCellChange(p.id, field, Number(e.target.value) || 0)}
                          className={`${w} text-right bg-transparent border-0 border-b border-dashed border-neutral-200 hover:border-neutral-400 focus:border-indigo-500 focus:outline-none px-0.5`}
                        />
                      );

                      return (
                        <tr key={p.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40 text-neutral-800 dark:text-neutral-300">
                          <td className="border border-neutral-200 px-2 py-2 text-center font-bold">{idx + 1}</td>
                          <td className="border border-neutral-200 px-2 py-2 text-center">{p.joined_date || '-'}</td>
                          <td className="border border-neutral-200 px-2 py-2">{p.branch || '본사'}</td>
                          <td className="border border-neutral-200 px-2 py-2 font-semibold">{p.employee_name}</td>
                          <td className="border border-neutral-200 px-2 py-2 text-center">{p.birth_date || '-'}</td>
                          
                          {/* 인라인 수정 칸 */}
                          <td className="border border-neutral-200 px-1 py-1 text-right">{editableInput('wage_rate', wage, "w-[90px]")}</td>
                          <td className="border border-neutral-200 px-1 py-1 text-center bg-indigo-50/10">{editableInput('working_days', days, "w-[50px]")}</td>
                          <td className="border border-neutral-200 px-1 py-1 text-center bg-indigo-50/10">{editableInput('total_working_hours', hours, "w-[60px]")}</td>
                          <td className="border border-neutral-200 px-1 py-1 text-right">{editableInput('base_salary', base, "w-[100px]")}</td>
                          
                          <td className="border border-neutral-200 px-2 py-2 text-right font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50/20">{sumPay.toLocaleString()}</td>
                          <td className="border border-neutral-200 px-1 py-1 text-right">{editableInput('deduction', deduction, "w-[90px]")}</td>
                          <td className="border border-neutral-200 px-2 py-2 text-right font-bold text-neutral-900 dark:text-white bg-neutral-100">{net.toLocaleString()}</td>
                        </tr>
                      );
                    })}

                    {/* 합계행 */}
                    <tr className="bg-neutral-50 dark:bg-neutral-950 font-bold text-neutral-900 dark:text-white text-right">
                      <td colSpan={5} className="border border-neutral-300 px-2 py-2.5 text-center bg-neutral-100 dark:bg-neutral-900">합 계</td>
                      <td className="border border-neutral-200 px-2 py-2">-</td>
                      <td className="border border-neutral-200 px-2 py-2 text-center">{colSums.days}일</td>
                      <td className="border border-neutral-200 px-2 py-2 text-center">{colSums.hours}시간</td>
                      <td className="border border-neutral-200 px-2 py-2">{colSums.base.toLocaleString()}</td>
                      <td className="border border-neutral-200 px-2 py-2 text-indigo-600 dark:text-indigo-400 bg-indigo-50/30">{colSums.paySum.toLocaleString()}</td>
                      <td className="border border-neutral-200 px-2 py-2 text-red-500">{colSums.deduction.toLocaleString()}</td>
                      <td className="border border-neutral-300 px-2 py-2 text-indigo-600 dark:text-indigo-400 bg-neutral-200">{colSums.net.toLocaleString()}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <SubscriptionGuard moduleId="hr">
      <div className="p-6 max-w-7xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold flex items-center gap-2 text-gray-900 dark:text-white">
            <Users className="text-indigo-500" /> 인사 &amp; 급여 관리
          </h1>
          <div className="flex gap-2">
            {tab === 'attendance' && (
              <button onClick={handleCheckIn} className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium ${isCheckedIn ? 'bg-orange-500 hover:bg-orange-600 text-white' : 'bg-green-500 hover:bg-green-600 text-white'}`}>
                <Clock className="w-4 h-4" /> {isCheckedIn ? '퇴근 처리' : '출근 처리'}
              </button>
            )}
            {tab === 'payroll' && canViewAllPayroll && (
                <>
                  <button onClick={() => { setLedgerBranch(currentViewBranchId || ''); setLedgerEdits({}); setShowLedgerModal(true); }} className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-medium shadow-sm">
                    📋 급여대장 (편집/출력)
                  </button>
                  <button onClick={() => setShowPayrollSettings(true)} className="flex items-center gap-2 px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 dark:bg-neutral-800 dark:text-gray-300 rounded-lg text-sm font-medium">
                    ⚙️ 급여 설정
                  </button>
                  <button onClick={() => setShowPayrollForm(true)} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium"><Plus className="w-4 h-4" />급여 등록</button>
                </>
              )}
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
            <button key={t.key} onClick={() => switchTab(t.key)}
              className={`px-4 py-2 rounded-md text-sm font-medium transition ${tab === t.key ? 'bg-white dark:bg-neutral-900 shadow text-indigo-600' : 'text-gray-500'}`}>
              {t.label}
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

        {/* 급여 등록 모달 - 알바/프리랜서 전용 수당 입력 개편 */}
        {/* 급여 등록 모달 - 알바/프리랜서 전용 수당 입력 개편 */}
        {showPayrollForm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 font-semibold">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-lg border border-gray-200 dark:border-neutral-800">
              <div className="flex items-center justify-between p-5 border-b dark:border-neutral-800">
                <h2 className="font-bold dark:text-white text-lg">알바 / 프리랜서 수당 등록</h2>
                <button onClick={() => setShowPayrollForm(false)}><X className="w-5 h-5 text-gray-400" /></button>
              </div>
              <form onSubmit={handlePayroll} className="p-5 space-y-4">
                
                {/* 등록 방식 선택 */}
                <div className="grid grid-cols-2 gap-2 bg-gray-100 dark:bg-neutral-800 p-1 rounded-lg">
                  <button
                    type="button"
                    onClick={() => { setIsDirectInput(false); setPayrollForm(p => ({ ...p, employee_name: '', employee_uid: '' })); }}
                    className={'py-1.5 text-xs rounded font-bold transition ' + (!isDirectInput ? 'bg-white dark:bg-neutral-700 shadow-sm text-gray-800 dark:text-white' : 'text-gray-400')}
                  >
                    등록된 직원 선택
                  </button>
                  <button
                    type="button"
                    onClick={() => { setIsDirectInput(true); setPayrollForm(p => ({ ...p, employee_name: '', employee_uid: '' })); }}
                    className={'py-1.5 text-xs rounded font-bold transition ' + (isDirectInput ? 'bg-white dark:bg-neutral-700 shadow-sm text-gray-800 dark:text-white' : 'text-gray-400')}
                  >
                    외부 알바/프리랜서 직접 기입
                  </button>
                </div>

                {/* 대상 직원 입력/선택 */}
                <div>
                  <label className="text-xs text-gray-500 font-bold">대상 이름 *</label>
                  {isDirectInput ? (
                    <input
                      type="text"
                      required
                      placeholder="이름을 입력하세요 (예: 김알바)"
                      value={payrollForm.employee_name}
                      onChange={e => setPayrollForm(p => ({ ...p, employee_name: e.target.value }))}
                      className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent font-bold"
                    />
                  ) : (
                    <select
                      required
                      value={payrollForm.employee_name}
                      onChange={e => handleEmployeeSelect(e.target.value)}
                      className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-900 font-bold"
                    >
                      <option value="">직원을 선택하세요</option>
                      {allStaff.filter(s => s.work_type === '알바' || s.work_type === '프리랜서').map(s => {
                        const name = s.user_name || s.name || '';
                        return <option key={s.uid} value={name}>{name} ({s.work_type} · {s.branch})</option>;
                      })}
                    </select>
                  )}
                </div>

                {/* 지점 선택 */}
                {isDirectInput && (
                  <div>
                    <label className="text-xs text-gray-500">배정 지점 *</label>
                    <select
                      required
                      value={payrollForm.branch || ''}
                      onChange={e => setPayrollForm(p => ({ ...p, branch: e.target.value }))}
                      className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-900"
                    >
                      <option value="">지점을 선택하세요</option>
                      {uniqueBranches.map(b => <option key={b} value={b}>{b}</option>)}
                    </select>
                  </div>
                )}

                {/* 생년월일 및 입사일자 입력 */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-gray-500 font-bold">생년월일</label>
                    <input
                      type="text"
                      placeholder="예: 950412"
                      value={payrollForm.birth_date}
                      onChange={e => setPayrollForm(p => ({ ...p, birth_date: e.target.value }))}
                      className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent font-medium"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-gray-500 font-bold">입사일자</label>
                    <input
                      type="date"
                      value={payrollForm.joined_date}
                      onChange={e => setPayrollForm(p => ({ ...p, joined_date: e.target.value }))}
                      className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent font-medium"
                    />
                  </div>
                </div>

                {/* 작업 기간 입력 */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-gray-500">작업 시작일 *</label>
                    <input
                      type="date"
                      required
                      value={jobStartDate}
                      onChange={e => setJobStartDate(e.target.value)}
                      className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent font-semibold"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-gray-500">작업 종료일 *</label>
                    <input
                      type="date"
                      required
                      value={jobEndDate}
                      onChange={e => setJobEndDate(e.target.value)}
                      className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent font-semibold"
                    />
                  </div>
                </div>

                {/* 정산 기준 선택 */}
                <div>
                  <label className="text-xs text-gray-500 font-bold">정산 기준 선택 *</label>
                  <div className="grid grid-cols-2 gap-2 mt-1 bg-gray-100 dark:bg-neutral-800 p-1 rounded-lg">
                    <button
                      type="button"
                      onClick={() => { setPayCalcType('DAILY'); setPayrollForm(p => ({ ...p, total_working_hours: '' })); }}
                      className={'py-1 rounded text-xs transition font-bold ' + (payCalcType === 'DAILY' ? 'bg-white dark:bg-neutral-700 shadow-sm text-indigo-600 dark:text-white' : 'text-gray-400')}
                    >
                      일당제 (일수 * 일당)
                    </button>
                    <button
                      type="button"
                      onClick={() => { setPayCalcType('HOURLY'); setPayrollForm(p => ({ ...p, working_days: '' })); }}
                      className={'py-1 rounded text-xs transition font-bold ' + (payCalcType === 'HOURLY' ? 'bg-white dark:bg-neutral-700 shadow-sm text-indigo-600 dark:text-white' : 'text-gray-400')}
                    >
                      시급제 (시간 * 시급)
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[11px] font-medium text-gray-500 dark:text-gray-300">근무 일수 (일)</label>
                    <input
                      type="number"
                      placeholder="자동 계산됨"
                      disabled={payCalcType === 'HOURLY'}
                      value={payrollForm.working_days}
                      onChange={e => setPayrollForm(p => ({ ...p, working_days: e.target.value }))}
                      className="w-full mt-1 px-2 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-center font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-gray-500 dark:text-gray-300">근무 시간 (시간)</label>
                    <input
                      type="number"
                      step="0.5"
                      placeholder="예: 120"
                      disabled={payCalcType === 'DAILY'}
                      value={payrollForm.total_working_hours}
                      onChange={e => setPayrollForm(p => ({ ...p, total_working_hours: e.target.value }))}
                      className="w-full mt-1 px-2 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-center font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-indigo-600 dark:text-gray-300">일당 / 시급 (원) *</label>
                    <input
                      type="number"
                      required
                      placeholder={payCalcType === 'DAILY' ? '예: 150000' : '예: 12000'}
                      value={payrollForm.wage_rate}
                      onChange={e => setPayrollForm(p => ({ ...p, wage_rate: e.target.value }))}
                      className="w-full mt-1 px-2 py-2 border border-indigo-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-center font-bold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-gray-500">원천징수/공제 선택</label>
                    <select
                      value={payrollForm.tax_type}
                      onChange={e => setPayrollForm(p => ({ ...p, tax_type: e.target.value }))}
                      className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-900 font-bold"
                    >
                      <option value="FREELANCER_3_3">3.3% 사업소득세</option>
                      <option value="FOUR_INSURANCES">4대보험 요율 적용</option>
                      <option value="NONE">공제 없음 (100% 지급)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-gray-500">정산 귀속월 *</label>
                    <input
                      type="month"
                      required
                      value={payrollForm.month}
                      onChange={e => setPayrollForm(p => ({ ...p, month: e.target.value }))}
                      className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent font-semibold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 bg-gray-50 dark:bg-neutral-800/50 p-3 rounded-xl border border-gray-100 dark:border-neutral-800">
                  <div>
                    <span className="text-xs text-gray-500">총 지급액(세전):</span>
                    <div className="text-sm font-bold text-gray-800 dark:text-gray-200 mt-0.5">
                      {payrollForm.base_salary ? Number(payrollForm.base_salary).toLocaleString() : 0}원
                    </div>
                  </div>
                  <div>
                    <span className="text-xs text-gray-500">원천징수 세금:</span>
                    <div className="text-sm font-bold text-red-500 mt-0.5">
                      -{payrollForm.deduction ? Number(payrollForm.deduction).toLocaleString() : 0}원
                    </div>
                  </div>
                </div>

                <div>
                  <label className="text-sm font-medium text-gray-700 dark:text-gray-300">비고 (메모)</label>
                  <input type="text" value={payrollForm.memo} onChange={e => setPayrollForm(prev => ({ ...prev, memo: e.target.value }))} className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" placeholder="예: 작업 지원 정산분" />
                </div>

                {payrollForm.base_salary && (
                  <div className="bg-indigo-50 dark:bg-indigo-900/20 rounded-lg p-3 text-sm text-indigo-700">
                    실수령액: <b>{(Number(payrollForm.base_salary) - Number(payrollForm.deduction || 0)).toLocaleString()}원</b>
                  </div>
                )}
                
                <div className="flex gap-3 pt-2">
                  <button type="button" onClick={() => setShowPayrollForm(false)} className="flex-1 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm font-semibold">취소</button>
                  <button type="submit" className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium font-bold">수당 등록</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* 휴가 신청 모달 */}
        {showLeaveForm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-md border border-gray-200 dark:border-neutral-800">
              <div className="flex items-center justify-between p-5 border-b dark:border-neutral-800"><h2 className="font-bold dark:text-white">휴가 신청</h2><button onClick={() => setShowLeaveForm(false)}><X className="w-5 h-5 text-gray-400" /></button></div>
              <form onSubmit={handleLeave} className="p-5 space-y-4">
                <div><label className="text-sm font-medium text-gray-700 dark:text-gray-300">신청자명 *</label><input required value={leaveForm.employee_name} onChange={e => setLeaveForm(f => ({ ...f, employee_name: e.target.value }))} className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" placeholder="본인 이름 입력" /></div>
                <div><label className="text-sm font-medium text-gray-700 dark:text-gray-300">휴가 구분</label>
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
        onSaved={loadAll}
        initialEditMode={payStubInitialEdit}
      />

      {/* 급여대장 이원화 편집 및 인쇄 모달 */}
      {showLedgerModal && renderLedgerModal()}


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
