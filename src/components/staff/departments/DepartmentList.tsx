import { Building, ChevronRight, Edit2, Plus, ShieldCheck, Trash2, UserCheck, Users } from 'lucide-react'
import { MODULE_OPTIONS } from './constants'
import { Department, DepartmentTranslator } from './types'

interface DepartmentListProps {
  branchesForGroup: string[]
  canManage: boolean
  displayedDepartments: Department[]
  getStaffName: (uid: string | null) => string
  isDirectorOrAbove: boolean
  onDelete: (department: Department) => void
  onEdit: (department: Department) => void
  onManageMembers: (department: Department) => void
  onOpenCreate: () => void
  t: DepartmentTranslator
}

export function DepartmentList({
  branchesForGroup,
  canManage,
  displayedDepartments,
  getStaffName,
  isDirectorOrAbove,
  onDelete,
  onEdit,
  onManageMembers,
  onOpenCreate,
  t,
}: DepartmentListProps) {
  return (
    <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden bg-white dark:bg-neutral-900">
      <div className="flex items-center justify-between px-5 py-4 bg-neutral-50 dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800">
        <div className="flex items-center gap-2">
          <Building className="w-4 h-4 text-indigo-500" />
          <span className="font-bold text-sm text-neutral-900 dark:text-white">{t('조직 부서/팀 관리')}</span>
          <span className="px-2 py-0.5 text-[10px] font-bold bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 rounded-full border border-indigo-100 dark:border-indigo-800">{displayedDepartments.length} {t('개 부서')}</span>
        </div>
        {canManage && (
          <button onClick={onOpenCreate} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg transition-colors shadow-sm">
            <Plus className="w-3.5 h-3.5" />
            {t('새 부서 만들기')}
          </button>
        )}
      </div>
      <div className="p-5 space-y-6">
        {branchesForGroup.map(branchName => {
          const branchDepartments = displayedDepartments.filter(department => department.branch === branchName)
          if (branchDepartments.length === 0 && !isDirectorOrAbove) return null

          return (
            <div key={branchName} className="space-y-3">
              <h4 className="text-xs font-extrabold text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5 uppercase tracking-wider"><span className="w-2 h-2 rounded-full bg-indigo-500" />{branchName} {t('지점')}</h4>
              {branchDepartments.length === 0 ? (
                <div className="py-4 px-4 border border-dashed border-neutral-200 dark:border-neutral-800 rounded-lg text-xs text-neutral-400 text-center">{t('등록된 부서가 없습니다.')}</div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {branchDepartments.map(department => (
                    <div key={department.id} className="border border-neutral-200 dark:border-neutral-800 rounded-xl p-4 bg-white dark:bg-neutral-900 shadow-sm hover:border-indigo-200 dark:hover:border-indigo-800 transition-all space-y-3 flex flex-col justify-between">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <h5 className="font-extrabold text-sm text-neutral-800 dark:text-neutral-100 flex items-center gap-1.5">{department.dept_name}</h5>
                          <span className="text-[10px] px-2 py-0.5 bg-neutral-100 dark:bg-neutral-800 text-neutral-500 rounded font-medium">{department.branch}</span>
                        </div>
                        <div className="text-xs space-y-1 text-neutral-500 dark:text-neutral-400 pt-1">
                          <div className="flex items-center gap-1.5"><UserCheck className="w-3.5 h-3.5 text-indigo-500" /><span>{t('부서장')}: <strong className="text-neutral-700 dark:text-neutral-300 font-semibold">{getStaffName(department.head_uid)}</strong></span></div>
                          <div className="flex items-center gap-1.5"><ShieldCheck className="w-3.5 h-3.5 text-purple-500" /><span>{t('담당 임원')}: <strong className="text-neutral-700 dark:text-neutral-300 font-semibold">{department.executive_uid ? getStaffName(department.executive_uid) : t('미지정 (동적 판정)')}</strong></span></div>
                          <div className="flex items-center gap-1.5"><Users className="w-3.5 h-3.5 text-neutral-400" /><span>{t('소속 인원')}: <strong className="text-neutral-700 dark:text-neutral-300 font-semibold">{department.member_uids.length}</strong>{t('명')}</span></div>
                          <div className="pt-1 flex flex-wrap gap-1 items-center">
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 inline shrink-0" />
                            <span className="text-[10px] text-neutral-400">{t('허용 모듈')}:</span>
                            {department.allowed_modules?.length ? department.allowed_modules.map(moduleKey => {
                              const module = MODULE_OPTIONS.find(item => item.key === moduleKey)
                              return <span key={moduleKey} className="text-[10px] px-1.5 py-0.5 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 rounded font-medium border border-emerald-200 dark:border-emerald-800">{module ? t(module.label) : moduleKey}</span>
                            }) : <span className="text-[10px] text-neutral-400 italic">{t('없음')}</span>}
                          </div>
                        </div>
                      </div>
                      <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-between gap-2">
                        <button onClick={() => onManageMembers(department)} className="flex items-center gap-1 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline"><span>{t('멤버 관리')}</span><ChevronRight className="w-3.5 h-3.5" /></button>
                        {canManage && <div className="flex items-center gap-1">
                          <button onClick={() => onEdit(department)} className="p-1 text-neutral-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors" title={t('부서 정보 수정')}><Edit2 className="w-3.5 h-3.5" /></button>
                          <button onClick={() => onDelete(department)} className="p-1 text-neutral-400 hover:text-red-600 dark:hover:text-red-400 transition-colors" title={t('부서 삭제')}><Trash2 className="w-3.5 h-3.5" /></button>
                        </div>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
