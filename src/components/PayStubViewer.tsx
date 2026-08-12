"use client"

import React, { useRef } from 'react'
import { AlertCircle } from 'lucide-react'
import { PayrollSettings } from './PayrollSettingsModal'
import { usePayStub } from "@/hooks/usePayStub"
import PayStubHeader from "./hr/PayStubHeader"
import PayStubDetailTable from "./hr/PayStubDetailTable"
import PayStubAttendanceTable from "./hr/PayStubAttendanceTable"
import { useLanguage } from "@/contexts/LanguageContext";

interface PayStubViewerProps {
  company_code: string
  payroll: any
  settings: PayrollSettings
  isOpen: boolean
  onClose: () => void
  companyName?: string
  onSaved?: () => void
  initialEditMode?: boolean
}

export default function PayStubViewer({ 
  company_code, 
  payroll, 
  settings, 
  isOpen, 
  onClose, 
  companyName = '우리회사', 
  onSaved, 
  initialEditMode = false 
}: PayStubViewerProps) {
    const { t } = useLanguage();
  const printRef = useRef<HTMLDivElement>(null)

  const {
    loadingAtt,
    attError,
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
  } = usePayStub({
    company_code,
    payroll,
    settings,
    isOpen,
    initialEditMode,
    onSaved
  })

  if (!isOpen || !payroll) return null

  // 세금 재인식 도우미 함수 (DetailTable 내부에서 base/allowances 수정 시 실시간 갱신용)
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

  const handlePrint = () => {
    const content = printRef.current
    if (!content) return
    
    const printWindow = window.open('', '_blank')
    if (!printWindow) return

    printWindow.document.write(`
      <html>
        <head>
          <title>${payroll.month.split('-')[0]}년 ${payroll.month.split('-')[1]}월분 급여명세서 인쇄</title>
          <style>
            body { font-family: 'Malgun Gothic', sans-serif; padding: 20px; color: black; background: white; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 13px; text-align: center; }
            th, td { border: 1px solid black; padding: 8px; }
            th { background-color: #f3f4f6; }
            .title { text-align: center; font-size: 24px; font-weight: bold; margin-bottom: 3px; }
            .month-sub { text-align: center; font-size: 18px; font-weight: bold; margin-bottom: 5px; color: #374151; }
            .subtitle { text-align: center; font-size: 13px; margin-bottom: 20px; color: #555; }
            .info-text { display: flex; justify-content: space-between; margin-bottom: 10px; font-size: 14px; }
            .text-right { text-align: right; }
            .font-bold { font-weight: bold; }
          </style>
        </head>
        <body>
          ${content.innerHTML}
          <script>
            window.onload = () => { window.print(); window.close(); }
          </script>
        </body>
      </html>
    `)
    printWindow.document.close()
  }

  const handleExcel = async () => {
    const XLSX = await import('xlsx')
    const wsData: any[][] = []
    wsData.push(['급여명세서'])
    wsData.push([])
    wsData.push([`성명: ${payroll.employee_name}`, `지급월: ${payroll.month}`, `회사명: ${companyName}`])
    wsData.push([])

    wsData.push(['지급 내역', '', '공제 내역', ''])
    wsData.push(['항목', '금액', '항목', '금액'])
    wsData.push(['기본급', currentBase, '건강보험', currentHealth])
    wsData.push(['성과/수당', currentBonus, '장기요양보험', currentLongTermCare])
    wsData.push(['식대', currentMeals, '국민연금', currentPension])
    wsData.push(['', '', '고용보험', currentEmployment])
    wsData.push(['', '', '소득세', currentIncomeTax])
    wsData.push(['', '', '지방소득세', currentLocalTax])
    if (currentOtherDeduction !== 0) {
      wsData.push(['', '', '기타공제(조정분)', currentOtherDeduction])
    }
    wsData.push(['과세합계', currentTaxable, '비과세합계', currentMeals])
    wsData.push(['지급합계', currentTotalPay, '공제합계', currentTotalDeduction])
    wsData.push(['실수령액', currentNetPay, '', ''])
    wsData.push([])
    
    wsData.push(['근로일수', '총 근로시간', '초과근로수당시간', '연장근로수당시간'])
    wsData.push([currentWorkingDays, currentTotalWorkingHours, currentOvertimeHours, currentExtendedHours])
    wsData.push(['야간근로수당시간', '휴일근로수당시간', '통상시급', '부양가족 수'])
    wsData.push([currentNightHours, currentHolidayHours, currentHourlyWage, currentDependents])
    wsData.push([])
    
    wsData.push(['계산방법(산출식)'])
    wsData.push(['항목', '산출방법', '항목', '산출방법'])
    wsData.push([
      '초과근로임금', `초과근로시간 * 통상시급${isFive ? ' * 1.5' : ''}`, 
      '연장근로수당', `연장근로시간 * 통상시급${isFive ? ' * 1.5' : ''}`
    ])
    wsData.push([
      '야간근로수당', isFive ? '야간근로시간 * 통상시급 * 0.5' : '해당 없음 (5인미만)', 
      '휴일근로수당', `휴일근로시간 * 통상시급${isFive ? ' * 1.5' : ''}`
    ])

    const ws = XLSX.utils.aoa_to_sheet(wsData)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, "급여명세서")
    XLSX.writeFile(wb, `급여명세서_${payroll.employee_name}_${payroll.month}.xlsx`)
  }

  const formatDate = (monthStr: string) => {
    if (!monthStr || !monthStr.includes('-')) return monthStr
    const [y, m] = monthStr.split('-')
    return `${y}년 ${m}월`
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col">
        {/* Header bar */}
        <PayStubHeader
          isEditing={isEditing}
          setIsEditing={setIsEditing}
          handleSave={handleSave}
          handlePrint={handlePrint}
          handleExcel={handleExcel}
          onClose={onClose}
        />

        <div className="p-6 overflow-y-auto bg-gray-50">
          <div ref={printRef} className="bg-white p-8 border shadow-sm max-w-[800px] mx-auto text-black relative">
            {attError && !isEditing && (
              <div className="absolute top-4 left-1/2 -translate-x-1/2 bg-red-50 text-red-600 px-4 py-2 rounded shadow border border-red-200 flex items-center gap-2 text-sm z-10 w-max max-w-[90%]">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{attError}</span>
              </div>
            )}

            {isEditing && (
              <div className="mb-4 bg-yellow-50 text-yellow-800 p-3 rounded-lg border border-yellow-200 flex items-center gap-2 text-xs font-semibold">
                <AlertCircle className="w-4 h-4 text-yellow-600 shrink-0" />
                {t('근무일수, 근무시간, 통상시급 등을 바꾸면 상단 지급/공제 금액 및 실지급액이 자동 계산되어 반응합니다.')}</div>
            )}

            <h1 className="text-3xl font-bold text-center mb-1">{t('급여명세서')}</h1>
            <p className="text-center text-lg font-bold text-neutral-700 dark:text-neutral-300 mb-3">
              {formatDate(payroll.month)}
            </p>
            <p className="text-center text-gray-500 mb-6">
              {payroll.start_date && payroll.end_date 
                ? '작업 기간: ' + payroll.start_date + ' ~ ' + payroll.end_date 
                : payroll.month.split('-')[0] + '년 ' + payroll.month.split('-')[1] + '월 귀속'}
            </p>
            
            <div className="flex justify-between items-end mb-4 font-medium">
              <div>{t('성명:')}<span className="font-bold">{payroll.employee_name}</span> {t('님')}</div>
              <div>{t('회사명:')}<span className="font-bold">{companyName}</span></div>
            </div>

            {/* 지급 / 공제 내역 표 */}
            <PayStubDetailTable
              isEditing={isEditing}
              editValues={editValues}
              setEditValues={setEditValues}
              handleBaseSalaryChange={handleBaseSalaryChange}
              currentBase={currentBase}
              currentBonus={currentBonus}
              currentMeals={currentMeals}
              currentPension={currentPension}
              currentHealth={currentHealth}
              currentLongTermCare={currentLongTermCare}
              currentEmployment={currentEmployment}
              currentIncomeTax={currentIncomeTax}
              currentLocalTax={currentLocalTax}
              currentOtherDeduction={currentOtherDeduction}
              currentTaxable={currentTaxable}
              currentTotalPay={currentTotalPay}
              currentTotalDeduction={currentTotalDeduction}
              currentNetPay={currentNetPay}
              updateCalculatedTaxes={updateCalculatedTaxes}
            />

            {/* 근태 및 근로시간 표 */}
            {loadingAtt && !isEditing ? (
              <div className="text-center p-4 text-sm text-gray-500">{t('근태 기록 분석 중...')}</div>
            ) : (
              <PayStubAttendanceTable
                isEditing={isEditing}
                editValues={editValues}
                setEditValues={setEditValues}
                handleHoursChange={handleHoursChange}
                handleHourlyWageChange={handleHourlyWageChange}
                currentWorkingDays={currentWorkingDays}
                currentTotalWorkingHours={currentTotalWorkingHours}
                currentOvertimeHours={currentOvertimeHours}
                currentExtendedHours={currentExtendedHours}
                currentNightHours={currentNightHours}
                currentHolidayHours={currentHolidayHours}
                currentHourlyWage={currentHourlyWage}
                currentDependents={currentDependents}
              />
            )}

            {/* 법정 계산 산출식 기준 정보 표 */}
            <table className="w-full border-collapse border border-black text-sm text-center mb-4">
              <thead>
                <tr>
                  <th className="border border-black bg-gray-200 p-2" colSpan={4}>{t('계산방법(산출식)')}{isFive === false && <span className="text-red-600 font-bold ml-2">{t('(5인 미만 사업장: 가산수당 1.5배 미적용)')}</span>}</th>
                </tr>
                <tr>
                  <th className="border border-black bg-gray-100 p-2 w-[20%]">{t('항목')}</th>
                  <th className="border border-black bg-gray-100 p-2 w-[30%]">{t('산출방법')}</th>
                  <th className="border border-black bg-gray-100 p-2 w-[20%]">{t('항목')}</th>
                  <th className="border border-black bg-gray-100 p-2 w-[30%]">{t('산출방법')}</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border border-black p-2">{t('초과근로임금')}</td>
                  <td className="border border-black p-2">{t('초과근로시간 * 통상시급')}{isFive ? ' * 1.5' : ''}</td>
                  <td className="border border-black p-2">{t('연장근로수당')}</td>
                  <td className="border border-black p-2">{t('연장근로시간 * 통상시급')}{isFive ? ' * 1.5' : ''}</td>
                </tr>
                <tr>
                  <td className="border border-black p-2">{t('야간근로수당')}</td>
                  <td className="border border-black p-2">{isFive ? '야간근로시간 * 통상시급 * 0.5' : '해당 없음 (5인미만)'}</td>
                  <td className="border border-black p-2">{t('휴일근로수당')}</td>
                  <td className="border border-black p-2">{t('휴일근로시간 * 통상시급')}{isFive ? ' * 1.5' : ''}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  )
}
