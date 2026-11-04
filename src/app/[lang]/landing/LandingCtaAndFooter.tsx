import Link from 'next/link'
import Footer from '@/components/Footer'
import { getRouteLocale } from '@/utils/locale'

interface LandingCtaAndFooterProps {
  lang: string
  step: number
  t: (key: string) => string
}

export function LandingCtaAndFooter({ lang, step, t }: LandingCtaAndFooterProps) {
  const loginHref = `/${getRouteLocale(lang)}/login`
  return <>
    <div className={`absolute inset-0 z-30 flex flex-col items-center justify-center transition-all duration-1000 ease-[cubic-bezier(0.16,1,0.3,1)] overflow-hidden ${step >= 4 ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'} ${step === 5 ? '-translate-y-20 scale-95 opacity-50' : 'translate-y-0 scale-100'}`}>
      <div className={`absolute inset-0 w-full h-full bg-cover bg-center ${step === 4 ? 'animate-slow-zoom' : ''}`} style={{ backgroundImage: "url('https://pub-c0ea6c312c9d4e518561e63f0d97b78b.r2.dev/City_street_view_skyscrapers_trees_202608101357.jpeg')" }} />
      <div className="absolute inset-0 bg-gradient-to-t from-black via-black/50 to-transparent" />
      <div className={`relative z-10 text-center mb-24 px-8 py-14 max-w-4xl mx-4 rounded-3xl border border-white/10 bg-white dark:bg-neutral-950/5 backdrop-blur-md shadow-2xl transition-all duration-1000 delay-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${step === 4 ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-16'}`}>
        <h1 className="text-4xl md:text-6xl font-extrabold text-white mb-6 tracking-tight leading-tight drop-shadow-md">{t('landing.step4.title1')}<br /><span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-blue-500">{t('landing.step4.title2')}</span></h1>
        <p className="text-lg md:text-xl text-zinc-300 mb-10 drop-shadow-sm font-medium">{t('landing.step4.desc')}</p>
        <div className="flex justify-center mb-10"><div className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-cyan-950/40 border border-cyan-500/40 text-cyan-300 text-sm font-bold shadow-[0_0_15px_rgba(34,211,238,0.2)]"><span className="flex h-2.5 w-2.5 relative"><span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75" /><span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-cyan-500" /></span>{t('landing.step4.badge')}</div></div>
        <Link href={loginHref} className="inline-flex items-center justify-center px-10 py-5 bg-white dark:bg-neutral-950 text-black rounded-full font-black text-lg hover:bg-zinc-200 hover:scale-105 hover:shadow-[0_0_40px_rgba(255,255,255,0.4)] transition-all duration-300 shadow-[0_0_20px_rgba(255,255,255,0.15)]">{t('landing.step4.cta')}</Link>
      </div>
    </div>
    <div className={`absolute bottom-0 w-full z-40 transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] bg-black ${step === 5 ? 'translate-y-0' : 'translate-y-full'}`}><Footer /></div>
    <div className="md:hidden fixed bottom-4 left-4 right-4 z-50 p-2 bg-black/80 backdrop-blur-md rounded-2xl border border-white/20 shadow-2xl flex items-center justify-between">
      <div className="pl-2"><span className="text-xs font-black text-white block">{t('landing.mobile.title')}</span><span className="text-[10px] text-cyan-400 font-bold">{t('landing.mobile.badge')}</span></div>
      <Link href={loginHref} className="px-5 py-2.5 bg-gradient-to-r from-blue-600 to-purple-600 text-white font-extrabold text-xs rounded-xl shadow-md active:scale-95 transition-transform">{t('landing.mobile.cta')}</Link>
    </div>
  </>
}
