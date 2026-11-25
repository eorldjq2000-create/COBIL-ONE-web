import { useEffect, useState } from 'react'
import { collection, getDocs, query, where } from 'firebase/firestore'
import { db } from '@/lib/firebase'
import { isLocalInstallMode } from '@/lib/local/localMode'
import { AttendanceStats, emptyAttendanceStats } from './types'
import { logPiiView } from '@/lib/audit/accessBeacon'

interface UsePayStubAttendanceOptions {
  company_code: string
  isOpen: boolean
  payroll: any
}

export function usePayStubAttendance({
  company_code,
  isOpen,
  payroll,
}: UsePayStubAttendanceOptions) {
  const [loadingAtt, setLoadingAtt] = useState(false)
  const [attError, setAttError] = useState<string | null>(null)
  const [attStats, setAttStats] = useState<AttendanceStats>(emptyAttendanceStats)

  useEffect(() => {
    if (isLocalInstallMode() || !db || !isOpen || !payroll || !company_code) return

    const fetchAttendance = async () => {
      setLoadingAtt(true)
      setAttError(null)

      try {
        const targetUid = payroll?.employee_uid
        const firstDay = `${payroll?.month}-01`
        const lastDay = `${payroll?.month}-31`
        const attendanceQuery = targetUid
          ? query(
              collection(db, 'Companies', company_code, 'Attendance'),
              where('uid', '==', targetUid)
            )
          : query(
              collection(db, 'Companies', company_code, 'Attendance'),
              where('date', '>=', firstDay),
              where('date', '<=', lastDay)
            )
        const snapshot = await getDocs(attendanceQuery)
        const records = snapshot.docs.map(document => document.data())
        const targetName = (payroll?.employee_name || '').trim()
        const monthRecords = records.filter(record => {
          if (targetUid) {
            const d = record.date || ''
            return d >= firstDay && d <= lastDay
          }

          const employeeName = (record.employee_name || record.user_name || record.name || '').trim()
          return employeeName === targetName
        })

        if (monthRecords.length === 0) {
          setAttError('해당 직원의 이번 달 근태 기록이 없습니다. (이름을 확인해 주세요)')
        }

        let statutoryHolidayDates = new Set<string>()
        try {
          const { fetchPublicHolidays } = await import('@/lib/hr/koreaHolidayApi')
          const [year, month] = (payroll?.month || '').split('-')
          if (year && month) {
            const holidayResponse = await fetchPublicHolidays(year, month)
            if (holidayResponse.success && holidayResponse.holidays) {
              holidayResponse.holidays.forEach(holiday => {
                if (holiday.isHoliday) statutoryHolidayDates.add(holiday.formattedDate)
              })
            }
          }
        } catch (holidayError) {
          console.warn('Statutory holiday fetch fallback:', holidayError)
        }

        let workingDays = 0
        let totalWorkingHours = 0
        let nightHours = 0
        let holidayHours = 0
        const weeklyHours: Record<string, number> = {}
        let dailyOvertimeTotal = 0

        monthRecords.forEach(record => {
          if (!record.check_in) return
          workingDays++
          if (!record.check_out) return

          const [inHour, inMinute] = record.check_in.split(':').map(Number)
          const [outHour, outMinute] = record.check_out.split(':').map(Number)
          let durationMinutes = outHour * 60 + outMinute - (inHour * 60 + inMinute)
          if (durationMinutes < 0) durationMinutes += 24 * 60

          const breakMinutes = durationMinutes >= 9 * 60 ? 60 : durationMinutes >= 4.5 * 60 ? 30 : 0
          const hours = (durationMinutes - breakMinutes) / 60
          totalWorkingHours += hours

          const attendanceDate = new Date(record.date)
          const dayOfWeek = attendanceDate.getDay()
          const isoDate = new Date(attendanceDate)
          isoDate.setHours(0, 0, 0, 0)
          isoDate.setDate(isoDate.getDate() + 3 - (isoDate.getDay() + 6) % 7)
          const firstIsoWeek = new Date(isoDate.getFullYear(), 0, 4)
          const weekNumber = 1 + Math.round(
            ((isoDate.getTime() - firstIsoWeek.getTime()) / 86400000 - 3 + (firstIsoWeek.getDay() + 6) % 7) / 7
          )
          const weekKey = `${isoDate.getFullYear()}-W${weekNumber}`
          if (!weeklyHours[weekKey]) weeklyHours[weekKey] = 0

          const startMinutes = inHour * 60 + inMinute
          const endMinutes = startMinutes + durationMinutes
          const getOverlap = (startA: number, endA: number, startB: number, endB: number) =>
            Math.max(0, Math.min(endA, endB) - Math.max(startA, startB))
          const nightMinutes =
            getOverlap(startMinutes, endMinutes, 1320, 1800) +
            getOverlap(startMinutes, endMinutes, 0, 360)
          if (nightMinutes > 0) nightHours += nightMinutes / 60

          if (dayOfWeek === 0 || statutoryHolidayDates.has(record.date)) {
            holidayHours += hours
          } else {
            let dailyRegularHours = hours
            if (hours > 8) {
              dailyOvertimeTotal += hours - 8
              dailyRegularHours = 8
            }
            weeklyHours[weekKey] += dailyRegularHours
          }
        })

        let weeklyOvertimeTotal = 0
        Object.values(weeklyHours).forEach(regularHours => {
          if (regularHours > 40) weeklyOvertimeTotal += regularHours - 40
        })

        setAttStats({
          workingDays,
          totalWorkingHours: Number(totalWorkingHours.toFixed(1)),
          overtimeHours: Number((dailyOvertimeTotal + weeklyOvertimeTotal).toFixed(1)),
          extendedHours: Number((dailyOvertimeTotal + weeklyOvertimeTotal).toFixed(1)),
          nightHours: Number(nightHours.toFixed(1)),
          holidayHours: Number(holidayHours.toFixed(1)),
        })
        void logPiiView('hr.paystub', { ids: payroll?.employee_uid ? [payroll.employee_uid] : [] })
      } catch (error: any) {
        console.error('Failed to fetch attendance for pay stub', error)
        setAttError(`근태 데이터를 불러오는 중 오류가 발생했습니다: ${error.message}`)
      } finally {
        setLoadingAtt(false)
      }
    }

    fetchAttendance()
  }, [isOpen, payroll, company_code])

  return { attError, attStats, loadingAtt }
}
