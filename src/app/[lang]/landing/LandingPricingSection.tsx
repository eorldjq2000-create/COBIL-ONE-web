import { Database, Layers, Plus, Users } from 'lucide-react'
import LiquidGlassCard from '@/components/common/LiquidGlassCard'
import { MODULE_DATA } from '@/data/landingModules'

interface LandingPricingSectionProps {
  basePrice: number
  onSelectCoreStrength: (index: number) => void
  onSelectModule: (index: number) => void
  step: number
  t: (key: string) => string
}

interface CoreStrengthCard {
  icon: typeof Database
  cardClassName: string
  iconClassName: string
  title: string
  price?: string
  desc: string
}

const coreStrengthCards: CoreStrengthCard[] = [
  { icon: Database, cardClassName: 'hover:!border-blue-400/50', iconClassName: 'bg-blue-500/20 text-blue-400', title: 'landing.step3.card1.title', price: 'landing.step3.card1.price', desc: 'landing.step3.card1.desc' },
  { icon: Users, cardClassName: 'hover:!border-purple-400/50', iconClassName: 'bg-purple-500/20 text-purple-400', title: 'landing.step3.card2.title', desc: 'landing.step3.card2.desc' },
  { icon: Layers, cardClassName: 'hover:!border-cyan-400/50', iconClassName: 'bg-cyan-500/20 text-cyan-400', title: 'landing.step3.card3.title', desc: 'landing.step3.card3.desc' },
]

export function LandingPricingSection({ basePrice, onSelectCoreStrength, onSelectModule, step, t }: LandingPricingSectionProps) {
  const formatCurrency = (value: number) => value.toLocaleString()
  return (
    <div className={`absolute inset-0 z-30 flex items-center justify-center transition-all duration-1000 ease-[cubic-bezier(0.16,1,0.3,1)] overflow-hidden ${step >= 3 ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'} ${step >= 4 ? '-translate-y-full opacity-0' : 'translate-y-0'}`}>
      <div className="absolute inset-0 bg-zinc-950" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-cyan-900/10 via-zinc-950/80 to-zinc-950" />
      <div className="relative z-10 w-full max-w-7xl mx-auto px-4 md:px-6 max-h-[85dvh] overflow-y-auto custom-scrollbar grid grid-cols-1 lg:grid-cols-2 gap-8 items-center py-6">
        <div className="flex flex-col items-center justify-center gap-6">
          <div className="text-center mb-4"><h2 className="text-3xl md:text-5xl font-black text-white mb-4 tracking-tight drop-shadow-md break-keep whitespace-pre-line">{t('landing.step3.title1')}</h2><p className="text-zinc-400 text-lg max-w-lg mx-auto break-keep">{t('landing.step3.desc')}</p></div>
          <div className="relative flex flex-col items-center w-full max-w-xl">
            <LiquidGlassCard className="w-full mb-4 !p-6 !bg-cyan-950/30 !border-cyan-500/30 shadow-[0_0_30px_rgba(34,211,238,0.15)] transition-all duration-300 hover:-translate-y-1 hover:!border-cyan-400/60">
              <div className="flex items-center justify-between w-full"><div className="flex items-center gap-4"><div className="w-12 h-12 rounded-xl bg-cyan-900/50 flex items-center justify-center text-cyan-400"><Database className="w-6 h-6" /></div><div><div className="text-white font-bold">{t('landing.step3.base_platform')}</div><div className="text-xs text-cyan-400">{t('landing.step3.core_module')}</div></div></div><div className="text-lg font-black text-white">{formatCurrency(basePrice)}</div></div>
            </LiquidGlassCard>
            <Plus className="text-zinc-600 mb-4 w-6 h-6" />
            <LiquidGlassCard className="w-full mb-4 !p-6 !bg-zinc-900/80 !border-cyan-500/40 shadow-[0_0_30px_rgba(34,211,238,0.05)] transition-all duration-300 hover:-translate-y-1 hover:!border-cyan-400/50">
              <div className="flex flex-col gap-4 relative">
                <div className="relative -mt-3 mb-4 mx-auto px-4 py-1 bg-cyan-500/20 border border-cyan-400 rounded-full text-cyan-300 text-xs font-bold whitespace-nowrap shadow-[0_0_15px_rgba(34,211,238,0.5)] flex items-center gap-2 z-10 backdrop-blur-sm w-max"><span className="flex h-2 w-2 relative"><span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75" /><span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-500" /></span>{t('landing.step3.free_trial')}</div>
                <div className="text-center text-zinc-400 font-semibold mb-2">{t('landing.step3.assemble_module')}</div>
                {[{ modules: MODULE_DATA.slice(0, 4), className: 'animate-marquee', offset: 0 }, { modules: MODULE_DATA.slice(4, 8), className: 'animate-marquee-reverse', offset: 4 }].map(row => <div key={row.offset} className={`${row.className} gap-3`}>{[...row.modules, ...row.modules].map((module, index) => <div key={`${row.offset}-${index}`} onClick={() => onSelectModule(index % 4 + row.offset)} className="flex flex-col items-center justify-center min-w-[110px] shrink-0 gap-2 opacity-60 hover:opacity-100 transition-opacity cursor-pointer"><div className="w-12 h-12 rounded-xl bg-zinc-800 border border-zinc-700 flex items-center justify-center text-zinc-300 shadow-[0_0_10px_rgba(255,255,255,0.05)]"><module.icon className="w-6 h-6" /></div><div className="whitespace-nowrap text-xs text-gray-200 font-medium w-full text-center">{t(module.titleKey)}</div></div>)}</div>)}
              </div>
            </LiquidGlassCard>
          </div>
        </div>
        <div className="flex flex-col gap-4">
          {coreStrengthCards.map((card, index) => {
            const Icon = card.icon
            return <LiquidGlassCard key={card.title} onClick={() => onSelectCoreStrength(index)} className={`!p-6 !bg-zinc-900/40 !border-zinc-800 transition-all duration-300 ease-in-out hover:-translate-y-1 ${card.cardClassName} cursor-pointer`}><div className="flex items-start gap-4"><div className={`mt-1 ${card.iconClassName} p-2 rounded-lg`}><Icon className="w-5 h-5" /></div><div><h3 className="text-lg font-bold text-white mb-1">{t(card.title)}</h3>{card.price && <div className="text-blue-400 font-black mb-2">{t(card.price).replace('{price}', basePrice.toLocaleString('ko-KR'))}</div>}<p className="text-sm text-zinc-400 leading-relaxed">{t(card.desc)}</p></div></div></LiquidGlassCard>
          })}
        </div>
      </div>
    </div>
  )
}
