import type { RefObject } from 'react'
import LiquidGlassCard from '@/components/common/LiquidGlassCard'
import { MODULE_DATA } from '@/data/landingModules'

interface LandingModulePanelProps {
  innerScrollRef: RefObject<HTMLDivElement | null>
  onSelectModule: (index: number) => void
  step: number
  t: (key: string) => string
}

export function LandingModulePanel({ innerScrollRef, onSelectModule, step, t }: LandingModulePanelProps) {
  return (
    <div className={`absolute inset-0 z-30 flex items-center justify-center p-4 md:p-10 transition-all duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${step === 2 ? 'opacity-100 scale-100 pointer-events-auto' : 'opacity-0 scale-90 pointer-events-none'}`}>
      <div className="relative w-full max-w-7xl h-[85vh] bg-black/90 backdrop-blur-3xl border border-zinc-800 rounded-2xl p-6 md:p-10 flex flex-col justify-between shadow-2xl overflow-hidden">
        <div className="relative z-10 flex items-center justify-between border-b border-zinc-800/80 pb-5 mb-6">
          <div className="flex items-center gap-3"><span className="w-2 h-2 rounded-full bg-zinc-500 animate-pulse" /><h2 className="text-lg font-semibold text-zinc-100 tracking-wide">{t('landing.step2.hud1')}</h2></div>
          <span className="text-[11px] text-zinc-500 font-mono tracking-widest">{t('landing.step2.hud2')}</span>
        </div>
        <div ref={innerScrollRef} className="relative z-10 flex-1 overflow-y-auto pr-4 custom-scrollbar grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 auto-rows-max">
          {MODULE_DATA.map((module, index) => {
            const IconComponent = module.icon
            const isLarge = index === 0 || index === 3
            return <div key={index} className={`transition-all ease-[cubic-bezier(0.16,1,0.3,1)] ${isLarge ? 'md:col-span-2 lg:col-span-2 row-span-2' : 'col-span-1'}`} style={{ transitionDuration: '800ms', transitionDelay: `${step === 2 ? index * 0.05 : 0}s`, opacity: step === 2 ? 1 : 0, transform: step === 2 ? 'translateY(0) scale(1)' : 'translateY(60px) scale(0.9)' }}>
              <LiquidGlassCard onClick={() => onSelectModule(index)} className="h-full group !p-6 transition-all duration-300 ease-in-out hover:-translate-y-1 !border-zinc-800/80 hover:!border-zinc-500/50 !bg-zinc-950/80 hover:!bg-zinc-900/90 cursor-pointer" bgImage={isLarge ? '/cybernetic_dashboard_bg.webp' : undefined} bgClassName="opacity-20 transition-opacity group-hover:opacity-30">
                <div className="absolute top-0 right-0 text-[10px] font-mono text-zinc-500 opacity-60 group-hover:text-cyan-400 group-hover:opacity-100 transition-colors">MODULE {(index + 1).toString().padStart(2, '0')}</div>
                <div className={`relative mb-4 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-900 border border-zinc-800 transition-all duration-300 group-hover:bg-zinc-800/80 group-hover:scale-110 ${isLarge ? 'text-cyan-400 border-cyan-900/50 group-hover:shadow-[0_0_20px_rgba(34,211,238,0.4)]' : 'text-zinc-400 group-hover:text-zinc-100 group-hover:border-zinc-600'}`}><IconComponent className="h-6 w-6 stroke-[1.5]" /></div>
                <h3 className={`relative text-base font-bold transition-colors ${isLarge ? 'text-white text-lg' : 'text-zinc-200 group-hover:text-white'}`}>{t(module.titleKey)}</h3>
                <p className={`relative mt-2 text-sm leading-relaxed whitespace-pre-line ${isLarge ? 'text-zinc-300 mt-3' : 'text-zinc-400'}`}>{t(module.descKey)}</p>
              </LiquidGlassCard>
            </div>
          })}
        </div>
        <div className="relative z-10 pt-5 border-t border-zinc-800/80 flex items-center justify-between text-[11px] text-zinc-500 font-mono"><span>{t('landing.step2.hud3')}</span><span>{t('landing.step2.hud4')}</span></div>
      </div>
    </div>
  )
}
