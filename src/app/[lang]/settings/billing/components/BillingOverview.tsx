interface BillingOverviewProps {
  appUser: any
  formatCurrency: (value: number) => string
  selectedModuleCount: number
  serviceCredits: number
  t: (key: string) => string
  trialDaysLeft: number
}

export function BillingOverview({
  appUser,
  formatCurrency,
  selectedModuleCount,
  serviceCredits,
  t,
  trialDaysLeft,
}: BillingOverviewProps) {
  return <>
    {trialDaysLeft > 0 && <div className="mb-6 p-4 rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 text-white shadow-lg flex flex-col md:flex-row items-start md:items-center justify-between gap-3"><div className="flex items-center gap-3"><span className="text-2xl">🎉</span><div><div className="font-extrabold text-base">{t('신규 및 체험 고객 무상 전 모듈 100% 무제한 무료 제공!')}</div><div className="text-xs text-blue-100 mt-0.5">{t('체험 기간 동안은 별도 결제 없이 전 메뉴(창고, SCM, 회계, 영업, 생산, 인사, 결재)를 자유롭게 이용하실 수 있습니다.')}</div></div></div><span className="px-3 py-1 bg-white/20 backdrop-blur-md rounded-full text-xs font-bold shrink-0">{trialDaysLeft}{t('일 남음')}</span></div>}
    <div className="mb-4 p-4 rounded-2xl bg-gradient-to-r from-emerald-500/10 via-teal-500/10 to-emerald-500/10 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between"><div className="flex items-center gap-3"><div className="p-2.5 bg-emerald-600 text-white rounded-xl font-bold">💳</div><div><div className="text-xs font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">{t('보유 서비스 크레딧 & AI 잔여 토큰')}</div><div className="text-lg font-black text-neutral-900 dark:text-white">{formatCurrency(serviceCredits)} <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">({t('SLA 보상 & 보유 크레딧')})</span></div></div></div><div className="text-right"><div className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">{t('AI RAG 잔여 토큰 (AI 회의 & 사내 지식검색 전용)')}</div><div className="text-base font-extrabold text-purple-600 dark:text-purple-400">{typeof appUser?.ai_token_balance === 'number' ? `${appUser.ai_token_balance.toLocaleString()} Tokens` : '—'}</div></div></div>
    <div className="mb-6 p-4 rounded-2xl bg-purple-50/60 dark:bg-purple-950/20 border border-purple-200 dark:border-purple-800/50 space-y-3"><div className="flex items-center justify-between border-b border-purple-200 dark:border-purple-800/50 pb-2"><span className="font-extrabold text-sm text-purple-900 dark:text-purple-300">{t('AI 기능별 토큰 차감 기준 안내')}</span><span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-100 dark:bg-emerald-950/50 px-2.5 py-0.5 rounded-full">{t('답변 실패/오류 시 0개 차감 (100% 무료 보장)')}</span></div><div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-neutral-600 dark:text-neutral-300 font-medium">{[['AI ERP 지식검색 (RAG)', '5 Tokens', '/ 1회 질문'], ['AI 자동 요약 & 보고서', '10 Tokens', '/ 1회 요약'], ['온라인 AI 회의실 실시간 번역', '20 Tokens', '/ 1분']].map(([title, amount, unit]) => <div key={title} className="p-2.5 bg-white dark:bg-neutral-900 rounded-xl border border-purple-100 dark:border-purple-900/30"><span className="block font-bold text-neutral-900 dark:text-white">{t(title)}</span><span className="text-purple-600 dark:text-purple-400 font-black">{amount}</span> {t(unit)}</div>)}</div></div>
    <div className="mb-8 p-4 rounded-2xl bg-gradient-to-r from-blue-500/10 via-indigo-500/10 to-purple-500/10 border border-blue-200 dark:border-blue-800 flex flex-col md:flex-row items-start md:items-center justify-between gap-4"><div className="flex items-center gap-3"><div className="p-3 bg-blue-600 text-white rounded-xl font-bold text-lg shadow-sm">👥</div><div><div className="text-xs font-semibold text-blue-600 dark:text-blue-400 uppercase tracking-wider">{t('직원 수 자동 산정 안내')}</div><div className="text-lg font-bold text-neutral-900 dark:text-white flex items-center gap-2"><span>{t('이용 가능 인원:')}</span><span className="text-blue-600 dark:text-blue-400 text-2xl font-extrabold">{appUser?.planType === 'COMPANY_UNLIMITED' ? '무제한 (9999명)' : `총 ${5 + selectedModuleCount * 5}명`}</span></div></div></div><div className="text-xs text-neutral-500 dark:text-neutral-400 bg-white/80 dark:bg-neutral-900/80 px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800"><strong>{t('기본 5명')}</strong> {t('+ 선택 모듈당')} <strong>{t('+5명씩 실시간 자동 추가')}</strong>{t('됩니다!')}</div></div>
  </>
}
