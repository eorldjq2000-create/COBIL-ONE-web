"use client"

import { useState, useEffect } from 'react'
import { collection, getDocs, query, where } from 'firebase/firestore'
import { db } from '@/lib/firebase'
import { toast } from 'sonner'
import { PayrollSettings, defaultPayrollSettings } from '@/components/PayrollSettingsModal'
import { calculateHolidayPay } from '@/lib/hr/holidayPayCalculator'
import { useApiClient } from '@/lib/apiClient'

interface UsePayStubProps {
  company_code: string
  payroll: any
  settings: PayrollSettings
  isOpen: boolean
  initialEditMode?: boolean
  onSaved?: () => void
}

export function usePayStub({
  company_code,
  payroll,
  settings,
  isOpen,
  initialEditMode = false,
  onSaved
}: UsePayStubProps) {
  const apiFetch = useApiClient()
  const [loadingAtt, setLoadingAtt] = useState(false)
  const [attError, setAttError] = useState<string | null>(null)
  const [attStats, setAttStats] = useState({
    workingDays: 0,
    totalWorkingHours: 0,
    overtimeHours: 0,
    extendedHours: 0,
    nightHours: 0,
    holidayHours: 0
  })

  // 수정 관련 상태
  const [isEditing, setIsEditing] = useState(false)
  const [editValues, setEditValues] = useState({
    baseSalary: 0,
    bonus: 0,
    meals: 0,
    carAllowance: 0,
    childAllowance: 0,
    tenureAllowance: 0,
    otherAllowance: 0,
    health: 0,
    longTermCare: 0,
    pension: 0,
    employment: 0,
    incomeTax: 0,
    localTax: 0,
    otherDeduction: 0,
    workingDays: 0,
    totalWorkingHours: 0,
    overtimeHours: 0,
    extendedHours: 0,
    nightHours: 0,
    holidayHours: 0,
    hourlyWage: 0,
    dependents: 1
  })

  // 5인 미만 사업장 여부에 따른 배율 분기
  const isFive = settings.isFiveOrMore !== false
  const mult = isFive ? 1.5 : 1.0
  const nightMult = isFive ? 0.5 : 0

  useEffect(() => {
    if (!isOpen || !payroll || !company_code) return
    
    const fetchAttendance = async () => {
      setLoadingAtt(true)
      setAttError(null)
      try {
        const firstDay = `${payroll?.month}-01`
        const lastDay = `${payroll?.month}-31`
        const q = query(
          collection(db, 'Companies', company_code, 'Attendance'),
          where('date', '>=', firstDay),
          where('date', '<=', lastDay)
        )
        const snap = await getDocs(q)
        const records = snap.docs.map(d => d.data())
        
        const targetUid = payroll?.employee_uid
        const targetName = (payroll?.employee_name || '').trim()
        const monthRecords = records.filter(r => {
          if (targetUid && r.uid) {
            return r.uid === targetUid
          }
          const empName = (r.employee_name || r.user_name || r.name || '').trim()
          return empName === targetName
        })

        if (monthRecords.length === 0) {
          setAttError('해당 직원의 이번 달 근태 기록이 없습니다. (이름을 확인해 주세요)')
        }
        
        // 한국천문연구원 특일 정보 API를 통한 법정공휴일/대체공휴일 실시간 조회
        let statutoryHolidayDates = new Set<string>();
        try {
          const { fetchPublicHolidays } = await import('@/lib/hr/koreaHolidayApi');
          const [year, month] = (payroll?.month || '').split('-');
          if (year && month) {
            const hRes = await fetchPublicHolidays(year, month);
            if (hRes.success && hRes.holidays) {
              hRes.holidays.forEach(h => {
                if (h.isHoliday) statutoryHolidayDates.add(h.formattedDate);
              });
            }
          }
        } catch (hErr) {
          console.warn('Statutory holiday fetch fallback:', hErr);
        }

        let workingDays = 0
        let totalWorkingHours = 0
        let nightHours = 0
        let holidayHours = 0
        
        const weeklyHours: { [week: string]: number } = {}
        let dailyOvertimeTotal = 0
        
        monthRecords.forEach(r => {
          if (!r.check_in) return
          workingDays++
          if (!r.check_out) return
          
          const [inH, inM] = r.check_in.split(':').map(Number)
          const [outH, outM] = r.check_out.split(':').map(Number)
          
          let durationMinutes = (outH * 60 + outM) - (inH * 60 + inM)
          if (durationMinutes < 0) durationMinutes += 24 * 60
          
          let breakMinutes = 0
          if (durationMinutes >= 9 * 60) {
            breakMinutes = 60
          } else if (durationMinutes >= 4.5 * 60) {
            breakMinutes = 30
          }
          
          let hours = (durationMinutes - breakMinutes) / 60
          totalWorkingHours += hours
          
          const d = new Date(r.date)
          const dayOfWeek = d.getDay()
          
          const dCpy = new Date(d)
          dCpy.setHours(0, 0, 0, 0)
          dCpy.setDate(dCpy.getDate() + 3 - (dCpy.getDay() + 6) % 7)
          const week1 = new Date(dCpy.getFullYear(), 0, 4)
          const weekNum = 1 + Math.round(((dCpy.getTime() - week1.getTime()) / 86400000 - 3 + (week1.getDay() + 6) % 7) / 7)
          const weekStr = `${dCpy.getFullYear()}-W${weekNum}`
          
          if (!weeklyHours[weekStr]) weeklyHours[weekStr] = 0
          
          const startMin = inH * 60 + inM
          const endMin = startMin + durationMinutes
          
          const getOverlap = (s1: number, e1: number, s2: number, e2: number) => Math.max(0, Math.min(e1, e2) - Math.max(s1, s2))
          let nightMins = getOverlap(startMin, endMin, 1320, 1800) + getOverlap(startMin, endMin, 0, 360)
          
          if (nightMins > 0) {
            nightHours += nightMins / 60
          }
          
          // 일요일(0) 또는 천문연구원 정식 공휴일/대체공휴일인 경우 휴일 근로 적용
          const isStatutoryHoliday = statutoryHolidayDates.has(r.date);
          if (dayOfWeek === 0 || isStatutoryHoliday) {
            holidayHours += hours
          } else {
            let dailyReg = hours
            if (hours > 8) {
              dailyOvertimeTotal += (hours - 8)
              dailyReg = 8
            }
            weeklyHours[weekStr] += dailyReg
          }
        })
        
        let weeklyOvertimeTotal = 0
        Object.values(weeklyHours).forEach(regHours => {
          if (regHours > 40) {
            weeklyOvertimeTotal += (regHours - 40)
          }
        })
        
        setAttStats({
          workingDays,
          totalWorkingHours: Number(totalWorkingHours.toFixed(1)),
          overtimeHours: Number((dailyOvertimeTotal + weeklyOvertimeTotal).toFixed(1)),
          extendedHours: Number((dailyOvertimeTotal + weeklyOvertimeTotal).toFixed(1)),
          nightHours: Number(nightHours.toFixed(1)),
          holidayHours: Number(holidayHours.toFixed(1))
        })
      } catch (e: any) {
        console.error("Failed to fetch attendance for pay stub", e)
        setAttError(`근태 데이터를 불러오는 중 오류가 발생했습니다: ${e.message}`)
      } finally {
        setLoadingAtt(false)
      }
    }
    
    fetchAttendance()
  }, [isOpen, payroll, company_code])

  useEffect(() => {
    if (!isOpen || !payroll) return

    const baseAndBonus = Number(payroll?.base_salary || 0) + Number(payroll?.bonus || 0)
    const settingsSafe = settings || defaultPayrollSettings
    const defPension = Math.floor(baseAndBonus * ((settingsSafe.nationalPension || 4.5) / 100) / 10) * 10
    const defHealth = Math.floor(baseAndBonus * ((settingsSafe.healthInsurance || 3.545) / 100) / 10) * 10
    const defLongTermCare = Math.floor(defHealth * ((settingsSafe.longTermCare || 12.95) / 100) / 10) * 10
    const defEmployment = Math.floor(baseAndBonus * ((settingsSafe.employmentInsurance || 0.9) / 100) / 10) * 10
    const defIncomeTax = Math.floor(baseAndBonus * ((settingsSafe.incomeTaxRate || 3.0) / 100) / 10) * 10
    const defLocalTax = Math.floor(defIncomeTax * ((settingsSafe.localTaxRate || 10.0) / 100) / 10) * 10
    
    const defCalcTotalDeduction = defPension + defHealth + defLongTermCare + defEmployment + defIncomeTax + defLocalTax
    const defSavedDeduction = Number(payroll?.deduction || 0)
    const defOtherDeduction = defSavedDeduction - defCalcTotalDeduction
    const defHourlyWage = Math.floor(baseAndBonus / 209)

    setEditValues({
      baseSalary: payroll?.base_salary !== undefined ? Number(payroll?.base_salary) : 0,
      bonus: payroll?.bonus !== undefined ? Number(payroll?.bonus) : 0,
      meals: payroll?.meals !== undefined ? Number(payroll?.meals) : 0,
      carAllowance: payroll?.car_allowance !== undefined ? Number(payroll?.car_allowance) : 0,
      childAllowance: payroll?.child_allowance !== undefined ? Number(payroll?.child_allowance) : 0,
      tenureAllowance: payroll?.tenure_allowance !== undefined ? Number(payroll?.tenure_allowance) : 0,
      otherAllowance: payroll?.other_allowance !== undefined ? Number(payroll?.other_allowance) : 0,
      health: payroll?.health !== undefined ? Number(payroll?.health) : defHealth,
      longTermCare: payroll?.long_term_care !== undefined ? Number(payroll?.long_term_care) : defLongTermCare,
      pension: payroll?.pension !== undefined ? Number(payroll?.pension) : defPension,
      employment: payroll?.employment !== undefined ? Number(payroll?.employment) : defEmployment,
      incomeTax: payroll?.income_tax !== undefined ? Number(payroll?.income_tax) : defIncomeTax,
      localTax: payroll?.local_tax !== undefined ? Number(payroll?.local_tax) : defLocalTax,
      otherDeduction: payroll?.other_deduction !== undefined ? Number(payroll?.other_deduction) : defOtherDeduction,
      workingDays: payroll?.working_days !== undefined ? Number(payroll?.working_days) : attStats.workingDays,
      totalWorkingHours: payroll?.total_working_hours !== undefined ? Number(payroll?.total_working_hours) : attStats.totalWorkingHours,
      overtimeHours: payroll?.overtime_hours !== undefined ? Number(payroll?.overtime_hours) : attStats.overtimeHours,
      extendedHours: payroll?.extended_hours !== undefined ? Number(payroll?.extended_hours) : attStats.extendedHours,
      nightHours: payroll?.night_hours !== undefined ? Number(payroll?.night_hours) : attStats.nightHours,
      holidayHours: payroll?.holiday_hours !== undefined ? Number(payroll?.holiday_hours) : attStats.holidayHours,
      hourlyWage: payroll?.hourly_wage !== undefined ? Number(payroll?.hourly_wage) : defHourlyWage,
      dependents: payroll?.dependents !== undefined ? Number(payroll?.dependents) : 1
    })
    setIsEditing(initialEditMode)
  }, [isOpen, payroll, attStats, settings, initialEditMode])

  const updateCalculatedTaxes = (vals: typeof editValues) => {
    const taxable = vals.baseSalary + vals.bonus + vals.meals + vals.carAllowance + vals.childAllowance + vals.tenureAllowance + vals.otherAllowance
    const pension = Math.floor(taxable * (settings.nationalPension / 100) / 10) * 10
    const health = Math.floor(taxable * (settings.healthInsurance / 100) / 10) * 10
    const longTermCare = Math.floor(health * (settings.longTermCare / 100) / 10) * 10
    const employment = Math.floor(taxable * (settings.employmentInsurance / 100) / 10) * 10
    const incomeTax = Math.floor(taxable * (settings.incomeTaxRate / 100) / 10) * 10
    const localTax = Math.floor(incomeTax * (settings.localTaxRate / 100) / 10) * 10
    return {
      ...vals,
      pension,
      health,
      longTermCare,
      employment,
      incomeTax,
      localTax
    }
  }

// 근로기준법 제56조 준수 수당 자동 계산 도우미 (휴일 8h 이내 150%, 8h 초과 200%)
const computeTotalAllowances = (next: any, mult: number, nightMult: number, isFive: boolean) => {
  const overtimePay = next.overtimeHours * next.hourlyWage * mult
  const extendedPay = next.extendedHours * next.hourlyWage * mult
  const nightPay = next.nightHours * next.hourlyWage * nightMult
  
  let holidayPay = 0
  if (next.holidayHours > 0) {
    if (isFive) {
      const holidayRes = calculateHolidayPay({
        baseHourlyRate: next.hourlyWage,
        workHours: next.holidayHours,
        isHoliday: true,
        nightHours: 0
      })
      holidayPay = holidayRes.totalPay
    } else {
      holidayPay = next.holidayHours * next.hourlyWage * 1.0
    }
  }

  return Math.round(overtimePay + extendedPay + nightPay + holidayPay)
}

  const handleBaseSalaryChange = (val: number) => {
    setEditValues(p => {
      const next = { ...p, baseSalary: val }
      next.hourlyWage = Math.floor(val / 209)
      next.bonus = computeTotalAllowances(next, mult, nightMult, isFive)
      return updateCalculatedTaxes(next)
    })
  }

  const handleHourlyWageChange = (val: number) => {
    setEditValues(p => {
      const next = { ...p, hourlyWage: val }
      next.bonus = computeTotalAllowances(next, mult, nightMult, isFive)
      return updateCalculatedTaxes(next)
    })
  }

  const handleHoursChange = (field: 'overtimeHours' | 'extendedHours' | 'nightHours' | 'holidayHours', val: number) => {
    setEditValues(p => {
      const next = { ...p, [field]: val }
      next.bonus = computeTotalAllowances(next, mult, nightMult, isFive)
      return updateCalculatedTaxes(next)
    })
  }

  const currentBase = isEditing ? editValues.baseSalary : Number(payroll?.base_salary || 0)
  const currentBonus = isEditing ? editValues.bonus : Number(payroll?.bonus || 0)
  const currentMeals = isEditing ? editValues.meals : Number(payroll?.meals || 0)
  
  const currentTaxable = currentBase + currentBonus 
  const currentTotalPay = currentBase + currentBonus + currentMeals

  const calculatedPension = Math.floor(currentTaxable * (settings.nationalPension / 100) / 10) * 10
  const calculatedHealth = Math.floor(currentTaxable * (settings.healthInsurance / 100) / 10) * 10
  const calculatedLongTermCare = Math.floor(calculatedHealth * (settings.longTermCare / 100) / 10) * 10
  const calculatedEmployment = Math.floor(currentTaxable * (settings.employmentInsurance / 100) / 10) * 10
  const calculatedIncomeTax = Math.floor(currentTaxable * (settings.incomeTaxRate / 100) / 10) * 10
  const calculatedLocalTax = Math.floor(calculatedIncomeTax * (settings.localTaxRate / 100) / 10) * 10

  const isCalculated = Boolean(payroll?.id?.startsWith('calc-') || payroll?.isCalculated)

  const currentPension = isEditing ? editValues.pension : (payroll?.pension !== undefined ? Number(payroll.pension) : (isCalculated ? calculatedPension : 0))
  const currentHealth = isEditing ? editValues.health : (payroll?.health !== undefined ? Number(payroll.health) : (isCalculated ? calculatedHealth : 0))
  const currentLongTermCare = isEditing ? editValues.longTermCare : (payroll?.long_term_care !== undefined ? Number(payroll.long_term_care) : (isCalculated ? calculatedLongTermCare : 0))
  const currentEmployment = isEditing ? editValues.employment : (payroll?.employment !== undefined ? Number(payroll.employment) : (isCalculated ? calculatedEmployment : 0))
  const currentIncomeTax = isEditing ? editValues.incomeTax : (payroll?.income_tax !== undefined ? Number(payroll.income_tax) : (isCalculated ? calculatedIncomeTax : 0))
  const currentLocalTax = isEditing ? editValues.localTax : (payroll?.local_tax !== undefined ? Number(payroll.local_tax) : (isCalculated ? calculatedLocalTax : 0))
  
  const defaultTotalDeductions = calculatedPension + calculatedHealth + calculatedLongTermCare + calculatedEmployment + calculatedIncomeTax + calculatedLocalTax
  const currentOtherDeduction = isEditing ? editValues.otherDeduction : (payroll?.other_deduction !== undefined ? Number(payroll.other_deduction) : (isCalculated ? (Number(payroll?.deduction || 0) - defaultTotalDeductions) : Number(payroll?.deduction || 0)))

  const currentTotalDeduction = currentPension + currentHealth + currentLongTermCare + currentEmployment + currentIncomeTax + currentLocalTax + currentOtherDeduction
  const currentNetPay = currentTotalPay - currentTotalDeduction

  const currentWorkingDays = isEditing ? editValues.workingDays : (payroll?.working_days !== undefined ? Number(payroll?.working_days) : attStats.workingDays)
  const currentTotalWorkingHours = isEditing ? editValues.totalWorkingHours : (payroll?.total_working_hours !== undefined ? Number(payroll?.total_working_hours) : attStats.totalWorkingHours)
  const currentOvertimeHours = isEditing ? editValues.overtimeHours : (payroll?.overtime_hours !== undefined ? Number(payroll?.overtime_hours) : attStats.overtimeHours)
  const currentExtendedHours = isEditing ? editValues.extendedHours : (payroll?.extended_hours !== undefined ? Number(payroll?.extended_hours) : attStats.extendedHours)
  const currentNightHours = isEditing ? editValues.nightHours : (payroll?.night_hours !== undefined ? Number(payroll?.night_hours) : attStats.nightHours)
  const currentHolidayHours = isEditing ? editValues.holidayHours : (payroll?.holiday_hours !== undefined ? Number(payroll?.holiday_hours) : attStats.holidayHours)
  const currentHourlyWage = isEditing ? editValues.hourlyWage : (payroll?.hourly_wage !== undefined ? Number(payroll?.hourly_wage) : Math.floor(currentTaxable / 209))
  const currentDependents = isEditing ? editValues.dependents : (payroll?.dependents !== undefined ? Number(payroll?.dependents) : 1)

  const handleSave = async () => {
    try {
      const isCalculated = payroll?.id.startsWith('calc-') || payroll.isCalculated
      if (isCalculated) {
        // 가상으로 계산된 명세서를 실제 문서로 최실 저장 — 기존 POST 사용
        const res = await apiFetch('/api/hr/payroll', {
          method: 'POST',
          body: JSON.stringify({
            employee_uid: payroll?.employee_uid || '',
            employee_name: payroll?.employee_name,
            base_salary: editValues.baseSalary,
            bonus: editValues.bonus,
            meals: editValues.meals,
            car_allowance: editValues.carAllowance,
            child_allowance: editValues.childAllowance,
            tenure_allowance: editValues.tenureAllowance,
            other_allowance: editValues.otherAllowance,
            health: editValues.health,
            long_term_care: editValues.longTermCare,
            pension: editValues.pension,
            employment: editValues.employment,
            income_tax: editValues.incomeTax,
            local_tax: editValues.localTax,
            other_deduction: editValues.otherDeduction,
            deduction: currentTotalDeduction,
            net_pay: currentNetPay,
            working_days: editValues.workingDays,
            total_working_hours: editValues.totalWorkingHours,
            overtime_hours: editValues.overtimeHours,
            extended_hours: editValues.extendedHours,
            night_hours: editValues.nightHours,
            holiday_hours: editValues.holidayHours,
            hourly_wage: editValues.hourlyWage,
            dependents: editValues.dependents,
            month: payroll?.month,
            work_type: payroll?.work_type || '근무자',
            rank: payroll.rank || '사원',
            branch: payroll.branch || '본사',
            status: 'UNPAID',
          }),
        })
        if (!res.ok) {
          const data = await res.json().catch(() => ({}))
          throw new Error(data.error || '저장 실패')
        }
      } else {
        // 이미 있는 명세서 수정 — PUT 사용
        const res = await apiFetch('/api/hr/payroll', {
          method: 'PUT',
          body: JSON.stringify({
            payrollId: payroll?.id,
            base_salary: editValues.baseSalary,
            bonus: editValues.bonus,
            meals: editValues.meals,
            car_allowance: editValues.carAllowance,
            child_allowance: editValues.childAllowance,
            tenure_allowance: editValues.tenureAllowance,
            other_allowance: editValues.otherAllowance,
            health: editValues.health,
            long_term_care: editValues.longTermCare,
            pension: editValues.pension,
            employment: editValues.employment,
            income_tax: editValues.incomeTax,
            local_tax: editValues.localTax,
            other_deduction: editValues.otherDeduction,
            deduction: currentTotalDeduction,
            net_pay: currentNetPay,
            working_days: editValues.workingDays,
            total_working_hours: editValues.totalWorkingHours,
            overtime_hours: editValues.overtimeHours,
            extended_hours: editValues.extendedHours,
            night_hours: editValues.nightHours,
            holiday_hours: editValues.holidayHours,
            hourly_wage: editValues.hourlyWage,
            dependents: editValues.dependents,
          }),
        })
        if (!res.ok) {
          const data = await res.json().catch(() => ({}))
          throw new Error(data.error || '저장 실패')
        }
      }
      toast.success("명세서 내용이 직접 수정되어 저장되었습니다.")
      setIsEditing(false)
      if (onSaved) onSaved()
    } catch (err: any) {
      console.error(err)
      toast.error("저장 실패: " + err.message)
    }
  }

  return {
    loadingAtt,
    attError,
    attStats,
    isEditing,
    setIsEditing,
    editValues,
    setEditValues,
    isFive,
    mult,
    nightMult,
    currentBase,
    currentBonus,
    currentMeals,
    currentTaxable,
    currentTotalPay,
    currentPension,
    currentHealth,
    currentLongTermCare,
    currentEmployment,
    currentIncomeTax,
    currentLocalTax,
    currentOtherDeduction,
    currentTotalDeduction,
    currentNetPay,
    currentWorkingDays,
    currentTotalWorkingHours,
    currentOvertimeHours,
    currentExtendedHours,
    currentNightHours,
    currentHolidayHours,
    currentHourlyWage,
    currentDependents,
    handleBaseSalaryChange,
    handleHourlyWageChange,
    handleHoursChange,
    handleSave
  }
}
