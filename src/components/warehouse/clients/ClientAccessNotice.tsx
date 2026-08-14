import { Building2 } from 'lucide-react'
import Link from 'next/link'

interface ClientAccessNoticeProps {
  hasCustomPermission: boolean
  t: (key: string) => string
}

export function ClientAccessNotice({ hasCustomPermission, t }: ClientAccessNoticeProps) {
  const requiresPermission = !hasCustomPermission
  return <main className="w-full h-full overflow-y-auto custom-scrollbar p-6 md:p-8 animate-in fade-in duration-500"><div className="max-w-5xl mx-auto space-y-6 min-h-full"><div className="flex flex-col items-center justify-center min-h-[60vh] p-4 text-center"><div className="bg-neutral-100 dark:bg-neutral-800 rounded-full p-6 mb-6"><Building2 className="w-12 h-12 text-neutral-400" /></div><h2 className="text-2xl font-bold mb-4">{requiresPermission ? '접근 권한이 없습니다' : '베이직 플랜 기능입니다'}</h2><p className="text-neutral-500 mb-8 max-w-md">{requiresPermission ? '이 메뉴에 접근할 수 있는 권한이 없습니다. 관리자에게 문의하세요.' : '거래처 관리 기능은 베이직 플랜 이상에서 사용할 수 있습니다. 더 많은 기능을 이용하시려면 요금제를 업그레이드 해주세요.'}</p><Link href={requiresPermission ? '/dashboard' : '/billing'} className="bg-blue-600 hover:bg-blue-700 text-white font-medium px-6 py-3 rounded-xl transition-colors">{t(requiresPermission ? '대시보드로 돌아가기' : '요금제 업그레이드')}</Link></div></div></main>
}
