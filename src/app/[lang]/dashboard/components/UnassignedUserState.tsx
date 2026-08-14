import { LogOut, ShieldAlert } from 'lucide-react'

interface UnassignedUserStateProps {
  onSignOut: () => void
  t: (key: string) => string
}

export function UnassignedUserState({ onSignOut, t }: UnassignedUserStateProps) {
  return <main className="w-full min-h-[80vh] flex flex-col items-center justify-center p-4"><div className="bg-white dark:bg-neutral-900 rounded-3xl p-10 max-w-lg w-full text-center shadow-xl border border-neutral-200 dark:border-neutral-800"><div className="w-20 h-20 bg-blue-50 dark:bg-blue-900/30 rounded-full flex items-center justify-center mx-auto mb-6"><ShieldAlert className="w-10 h-10 text-blue-600 dark:text-blue-500" /></div><h1 className="text-2xl font-bold text-neutral-900 dark:text-white mb-4">{t('소속된 회사가 없습니다')}</h1><p className="text-neutral-500 dark:text-neutral-400 mb-8 leading-relaxed">{t('현재 개인(무소속) 상태입니다.')}<br />{t('직원으로 참여하시려면 대표님께')}<strong>{t('초대 코드')}</strong>{t('를 받아 다시 가입해주시고,')}<br />{t('새로운 회사 개설(대표 권한)이 필요하신 경우')}<strong>{t('고객센터')}</strong>{t('에 문의해 주세요.')}</p><div className="flex flex-col gap-3"><button onClick={onSignOut} className="w-full flex justify-center items-center gap-2 py-3 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-bold rounded-xl transition-colors"><LogOut className="w-4 h-4" />{t('로그아웃 후 다시 시작하기')}</button><p className="text-xs text-neutral-400 mt-2">{t('※ 문의처: support@cobuild.com')}</p></div></div></main>
}
