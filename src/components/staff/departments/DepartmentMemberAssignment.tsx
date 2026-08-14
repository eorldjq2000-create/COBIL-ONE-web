import { ArrowLeft, Check, Loader2 } from 'lucide-react'
import { Department, DepartmentStaff, DepartmentTranslator } from './types'

interface DepartmentMemberAssignmentProps {
  departments: Department[]
  department: Department
  isSubmitting: boolean
  onBack: () => void
  onSave: () => void
  onToggleMember: (uid: string) => void
  selectedMemberUids: string[]
  staff: DepartmentStaff[]
  t: DepartmentTranslator
}

export function DepartmentMemberAssignment({
  departments,
  department,
  isSubmitting,
  onBack,
  onSave,
  onToggleMember,
  selectedMemberUids,
  staff,
  t,
}: DepartmentMemberAssignmentProps) {
  const branchStaff = staff.filter(member => (member.branch || '본사') === (department.branch || '본사'))

  return (
    <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden bg-white dark:bg-neutral-900 p-5 space-y-4">
      <div className="flex items-center justify-between border-b dark:border-neutral-800 pb-3">
        <div className="flex items-center gap-2">
          <button onClick={onBack} className="p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors">
            <ArrowLeft className="w-4 h-4 text-neutral-600 dark:text-neutral-300" />
          </button>
          <div>
            <h4 className="font-extrabold text-neutral-800 dark:text-neutral-100 text-base">{department.dept_name} — {t('소속 멤버 배정')}</h4>
            <p className="text-xs text-neutral-400">{department.branch} {t('지점 소속 임직원 중 부서원을 선택하세요 (다중 소속 가능).')}</p>
          </div>
        </div>
        <button onClick={onSave} disabled={isSubmitting} className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg transition-colors shadow-sm">
          {isSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
          {isSubmitting ? t('저장 중...') : t('멤버 배정 저장')}
        </button>
      </div>
      {branchStaff.length === 0 ? (
        <div className="py-8 text-center text-xs text-neutral-400">{t('해당 지점에 등록된 임직원이 없습니다.')}</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
          {branchStaff.map(member => {
            const isChecked = selectedMemberUids.includes(member.uid)
            const userDepartments = departments.filter(item => item.member_uids.includes(member.uid))
            const otherDepartments = userDepartments.filter(item => item.id !== department.id)
            return (
              <div key={member.uid} onClick={() => onToggleMember(member.uid)} className={`p-3 rounded-lg border text-xs cursor-pointer transition-all flex items-center justify-between ${isChecked ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30 dark:border-indigo-500' : 'border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700 bg-white dark:bg-neutral-900'}`}>
                <div className="space-y-0.5">
                  <div className="font-bold text-neutral-800 dark:text-neutral-200 flex items-center gap-1.5">
                    <span>{member.user_name}</span>
                    <span className="text-[10px] px-1.5 py-0.5 bg-neutral-100 dark:bg-neutral-800 text-neutral-500 rounded font-normal">{member.rank || '사원'}</span>
                  </div>
                  <p className="text-[11px] text-neutral-400">{member.email}</p>
                  {userDepartments.length > 0 && (
                    <p className="text-[10px] text-indigo-600 dark:text-indigo-400 font-medium">
                      * {t('이미')} {userDepartments.length}{t('개 부서 소속 중')}
                      {otherDepartments.length > 0 && ` (${otherDepartments.map(item => item.dept_name).join(', ')})`}
                    </p>
                  )}
                </div>
                <input type="checkbox" checked={isChecked} onChange={() => {}} className="w-4 h-4 text-indigo-600 rounded border-neutral-300 focus:ring-indigo-500" />
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
