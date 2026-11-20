import { Loader2 } from 'lucide-react'
import { MODULE_OPTIONS } from './constants'
import { Department, DepartmentFormValues, DepartmentStaff, DepartmentTranslator } from './types'
import ModalPortal from '@/components/common/ModalPortal';

interface DepartmentFormModalProps {
  appUser: any
  companyBranches: string[]
  department?: Department | null
  formValues: DepartmentFormValues
  isBranchManager: boolean
  isSubmitting: boolean
  mode: 'create' | 'edit'
  onChange: <Key extends keyof DepartmentFormValues>(key: Key, value: DepartmentFormValues[Key]) => void
  onClose: () => void
  onSubmit: (event: React.FormEvent) => void
  onToggleModule: (key: string) => void
  staff: DepartmentStaff[]
  t: DepartmentTranslator
}

export function DepartmentFormModal({
  appUser,
  companyBranches,
  department,
  formValues,
  isBranchManager,
  isSubmitting,
  mode,
  onChange,
  onClose,
  onSubmit,
  onToggleModule,
  staff,
  t,
}: DepartmentFormModalProps) {
  const isCreateMode = mode === 'create'
  const staffBranch = isCreateMode ? formValues.branch : department?.branch
  const availableStaff = staff.filter(member => (member.branch || '본사') === staffBranch)

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 w-full max-w-md space-y-4 shadow-xl">
        <h3 className="font-extrabold text-base text-neutral-900 dark:text-white">
          {t(isCreateMode ? '새 부서 만들기' : '부서 정보 수정')}
        </h3>
        <form onSubmit={onSubmit} className="space-y-4">
          {isCreateMode && (
            <div className="space-y-1">
              <label htmlFor="department-branch-input" className="text-xs font-bold text-neutral-600 dark:text-neutral-400">{t('소속 지점')}</label>
              {isBranchManager ? (
                <input
                  id="department-branch-input"
                  type="text"
                  disabled
                  value={appUser?.branch || '본사'}
                  className="w-full text-xs p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-neutral-800 text-neutral-500 font-bold"
                />
              ) : (
                <select
                  id="department-branch-input"
                  value={formValues.branch}
                  onChange={event => onChange('branch', event.target.value)}
                  className="w-full text-xs p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200 font-medium"
                >
                  {companyBranches.map(branch => <option key={branch} value={branch}>{branch}</option>)}
                </select>
              )}
            </div>
          )}
          <div className="space-y-1">
            <label htmlFor="department-name-input" className="text-xs font-bold text-neutral-600 dark:text-neutral-400">{t('부서/팀 명칭')}</label>
            <input
              id="department-name-input"
              type="text"
              required
              placeholder={isCreateMode ? t('예: 영업1팀, 개발팀, 인사재무팀') : undefined}
              value={formValues.deptName}
              onChange={event => onChange('deptName', event.target.value)}
              className="w-full text-xs p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200 font-medium focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="department-head-select" className="text-xs font-bold text-neutral-600 dark:text-neutral-400">{t(isCreateMode ? '부서장 지정 (선택)' : '부서장 변경')}</label>
            <select id="department-head-select" value={formValues.headUid} onChange={event => onChange('headUid', event.target.value)} className="w-full text-xs p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200 font-medium">
              <option value="">-- {t('부서장 미지정')} --</option>
              {availableStaff.filter(member => Boolean(member.member_id)).map(member => <option key={member.uid} value={member.member_id ?? ''}>{member.user_name} ({member.rank || '사원'})</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <label htmlFor="department-executive-select" className="text-xs font-bold text-neutral-600 dark:text-neutral-400">{t(isCreateMode ? '담당 임원 지정 (선택)' : '담당 임원 변경')}</label>
            <select id="department-executive-select" value={formValues.executiveUid} onChange={event => onChange('executiveUid', event.target.value)} className="w-full text-xs p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200 font-medium">
              <option value="">-- {t('미지정 (지점장/이사 이상 동적 판정)')} --</option>
              {availableStaff.map(member => <option key={member.uid} value={member.uid}>{member.user_name} ({member.rank || '사원'})</option>)}
            </select>
          </div>
          <div className="space-y-1.5 pt-1">
            <span className="text-xs font-bold text-neutral-600 dark:text-neutral-400 block">{t('부서 허용 모듈 (쓰기 권한 근거)')}</span>
            <div className="grid grid-cols-2 gap-2 p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/50">
              {MODULE_OPTIONS.map(module => (
                <label key={module.key} className="flex items-center gap-2 text-xs cursor-pointer select-none">
                  <input type="checkbox" checked={formValues.allowedModules.includes(module.key)} onChange={() => onToggleModule(module.key)} className="w-4 h-4 text-indigo-600 rounded border-neutral-300 focus:ring-indigo-500" />
                  <span className="font-medium text-neutral-700 dark:text-neutral-300">{t(module.label)}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="px-3.5 py-2 text-xs font-bold text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors">{t('취소')}</button>
            <button type="submit" disabled={isSubmitting} className="px-4 py-2 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg transition-colors flex items-center gap-1.5">
              {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {t(isCreateMode ? '생성하기' : '수정 완료')}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  )
}
