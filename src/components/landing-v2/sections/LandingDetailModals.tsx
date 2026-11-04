import Link from 'next/link';
import { Database, Layers, Users } from 'lucide-react';
import { MODULE_DATA } from '@/data/landingModules';
import { getRouteLocale } from '@/utils/locale';
import ModalPortal from '@/components/common/ModalPortal';

interface LandingDetailModalsProps {
  isAutoScrapingReady: boolean;
  lang: string;
  onCloseCoreStrength: () => void;
  onCloseModule: () => void;
  selectedCoreStrengthIdx: number | null;
  selectedModuleIdx: number | null;
  t: (key: string) => string;
}

const coreStrengths = [
  { id: 1, titleKey: 'landing.step3.card1.title', icon: Database, colorClass: 'text-blue-400', bgClass: 'bg-blue-900/20 border-blue-500/30', features: ['landing.step3.card1.f1', 'landing.step3.card1.f2', 'landing.step3.card1.f3'], benefitKey: 'landing.step3.card1.benefit' },
  { id: 2, titleKey: 'landing.step3.card2.title', icon: Users, colorClass: 'text-purple-400', bgClass: 'bg-purple-900/20 border-purple-500/30', features: ['landing.step3.card2.f1', 'landing.step3.card2.f2', 'landing.step3.card2.f3'], benefitKey: 'landing.step3.card2.benefit' },
  { id: 3, titleKey: 'landing.step3.card3.title', icon: Layers, colorClass: 'text-cyan-400', bgClass: 'bg-cyan-900/20 border-cyan-500/30', features: ['landing.step3.card3.f1', 'landing.step3.card3.f2', 'landing.step3.card3.f3'], benefitKey: 'landing.step3.card3.benefit' },
];

function ModalShell({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[100] flex items-center justify-center p-4" role="dialog">
        <div className="absolute inset-0 bg-black/60 backdrop-blur-md cursor-pointer transition-opacity duration-300" onClick={onClose} />
        <div className="relative w-full max-w-2xl max-h-[88dvh] overflow-y-auto custom-scrollbar bg-zinc-950/90 backdrop-blur-2xl border border-zinc-800/80 rounded-2xl p-6 md:p-8 shadow-[0_0_50px_rgba(0,0,0,0.8)] animate-in fade-in zoom-in-95 duration-300">
          <button onClick={onClose} className="absolute top-6 right-6 text-zinc-400 hover:text-white transition-colors z-10" aria-label="Close modal">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
          {children}
        </div>
      </div>
    </ModalPortal>
  );
}

export function LandingDetailModals({
  isAutoScrapingReady,
  lang,
  onCloseCoreStrength,
  onCloseModule,
  selectedCoreStrengthIdx,
  selectedModuleIdx,
  t,
}: LandingDetailModalsProps) {
  const loginHref = `/${getRouteLocale(lang)}/login`;
  const module = selectedModuleIdx === null ? null : MODULE_DATA[selectedModuleIdx];
  const core = selectedCoreStrengthIdx === null ? null : coreStrengths[selectedCoreStrengthIdx];
  return (
    <>
      {module && (
        <ModalShell onClose={onCloseModule}>
          <div className="flex flex-col gap-6">
            <div className="flex items-center gap-4">
              <div className="flex items-center justify-center w-14 h-14 rounded-xl bg-zinc-900 border border-zinc-800 text-cyan-400 shadow-[0_0_20px_rgba(34,211,238,0.2)]">
                <module.icon className="w-7 h-7" />
              </div>
              <div>
                <h2 className="text-2xl font-bold text-white">{t(module.titleKey)}</h2>
                <p className="text-sm text-cyan-400 font-mono mt-1">MODULE {(selectedModuleIdx! + 1).toString().padStart(2, '0')}</p>
              </div>
            </div>
            <div className="space-y-4 text-zinc-300 leading-relaxed whitespace-pre-line text-sm md:text-base border-t border-zinc-800/80 pt-6">
              <p className="font-semibold text-white mb-2">{t('landing.modal.features')}</p>
              <ul className="space-y-3">
                {module.features.map((feature, index) => (
                  <li key={index} className="flex flex-col gap-1 w-full bg-zinc-900/40 rounded-lg p-3 border border-zinc-800/60 hover:bg-zinc-800/50 transition-colors">
                    <details className="group">
                      <summary className="flex items-center gap-3 cursor-pointer select-none text-white hover:text-cyan-400 transition-colors list-none outline-none">
                        <svg className="w-5 h-5 text-cyan-500 shrink-0 group-open:rotate-90 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
                        <span className="font-semibold text-sm">{t(feature.key)}</span>
                      </summary>
                      <p className="mt-3 text-[13px] text-zinc-400 pl-8 leading-relaxed">
                        {feature.key === 'landing.core.m5.f3' ? t(isAutoScrapingReady ? 'landing.core.m5.f3.desc_auto' : 'landing.core.m5.f3.desc_manual') : t(`${feature.key}.desc`)}
                      </p>
                    </details>
                  </li>
                ))}
              </ul>
            </div>
            <div className="mt-4 p-4 rounded-xl bg-cyan-950/30 border border-cyan-900/50">
              <p className="text-xs font-bold text-cyan-400 uppercase tracking-wider mb-1">{t('landing.modal.benefits')}</p>
              <p className="text-sm text-cyan-100 font-medium">{t(module.benefitKey)}</p>
            </div>
            <div className="mt-4 flex justify-end">
              <Link href={loginHref} className="px-6 py-3 bg-white dark:bg-neutral-950 text-black font-bold rounded-xl hover:bg-zinc-200 transition-colors shadow-lg active:scale-95">
                {t('landing.modal.cta')}
              </Link>
            </div>
          </div>
        </ModalShell>
      )}
      {core && (
        <ModalShell onClose={onCloseCoreStrength}>
          <div className="flex flex-col gap-6">
            <div className="flex items-center gap-4">
              <div className={`flex items-center justify-center w-14 h-14 rounded-xl border ${core.bgClass} ${core.colorClass}`}>
                <core.icon className="w-7 h-7" />
              </div>
              <div>
                <h2 className="text-2xl font-bold text-white">{t(core.titleKey)}</h2>
                <p className={`text-sm font-mono mt-1 ${core.colorClass}`}>CORE STRENGTH 0{core.id}</p>
              </div>
            </div>
            <div className="space-y-4 text-zinc-300 leading-relaxed whitespace-pre-line text-sm md:text-base border-t border-zinc-800/80 pt-6">
              <p className="font-semibold text-white mb-2">{t('landing.modal.features')}</p>
              <ul className="space-y-3">
                {core.features.map((feature, index) => (
                  <li key={index} className="flex items-start gap-3">
                    <svg className={`w-5 h-5 mt-0.5 shrink-0 ${core.colorClass}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                    <span>{t(feature)}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className={`mt-4 p-4 rounded-xl border ${core.bgClass}`}>
              <p className={`text-xs font-bold uppercase tracking-wider mb-1 ${core.colorClass}`}>{t('landing.modal.benefits')}</p>
              <p className="text-sm text-white font-medium">{t(core.benefitKey)}</p>
            </div>
            <div className="mt-4 flex justify-end">
              <Link href={loginHref} className="px-6 py-3 bg-white dark:bg-neutral-950 text-black font-bold rounded-xl hover:bg-zinc-200 transition-colors shadow-lg active:scale-95">
                {t('landing.step4.cta')}
              </Link>
            </div>
          </div>
        </ModalShell>
      )}
    </>
  );
}

export default LandingDetailModals;
