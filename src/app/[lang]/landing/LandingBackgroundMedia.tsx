interface LandingBackgroundMediaProps {
  step: number
  t: (key: string) => string
}

export function LandingBackgroundMedia({ step, t }: LandingBackgroundMediaProps) {
  return (
    <div className="relative w-full h-full overflow-hidden">
      <div className="absolute inset-0 w-full h-full transition-opacity duration-1000 ease-[cubic-bezier(0.16,1,0.3,1)] overflow-hidden" style={{ opacity: step === 0 ? 1 : 0, pointerEvents: step === 0 ? 'auto' : 'none' }}>
        <video autoPlay loop muted playsInline poster="/images/city-skyline.webp" className="w-full h-full object-cover scale-[1.15] origin-left">
          <source src="/images/City_skyline_above_lake_ocean_202607211812.mp4" type="video/mp4" />
        </video>
      </div>
      <div className="absolute inset-0 w-full h-full transition-opacity duration-1000 ease-[cubic-bezier(0.16,1,0.3,1)] overflow-hidden" style={{ opacity: step === 1 ? 1 : 0, pointerEvents: step === 1 ? 'auto' : 'none' }}>
        <video autoPlay loop muted playsInline preload="none" poster="/images/Office_worker_looking_at_monitor_202607211742.jpeg" className="w-full h-full object-cover scale-[1.15] origin-right">
          <source src="/images/Employees_working_in_modern_office_202607211736.mp4" type="video/mp4" />
        </video>
      </div>
      <div className={`absolute inset-0 z-20 flex flex-col justify-center p-8 md:p-16 lg:p-20 transition-all duration-500 bg-gradient-to-r from-black/90 via-black/50 to-transparent ${step === 0 ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}>
        <div className="w-full max-w-4xl">
          <h1 className="text-4xl sm:text-6xl md:text-7xl font-extrabold tracking-tight leading-none mb-6 drop-shadow-[0_4px_30px_rgba(0,0,0,1)]">
            {t('landing.step0.title1')}<br />
            <span className="text-cyan-400 drop-shadow-[0_0_40px_rgba(34,211,238,0.8)]">{t('landing.step0.title2')}</span>
          </h1>
          <p className="text-lg md:text-2xl text-gray-100 font-light drop-shadow-[0_2px_10px_rgba(0,0,0,1)] max-w-2xl leading-relaxed">{t('landing.step0.desc')}</p>
        </div>
      </div>
    </div>
  )
}
