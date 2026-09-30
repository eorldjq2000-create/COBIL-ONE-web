import type { PointerEvent, RefObject } from 'react'
import { Cloud, CloudRain, CloudSnow, Sparkles, Sun } from 'lucide-react'
import Mascot3D, { type MascotMood } from '@/components/dashboard/Mascot3D'

interface WeatherInfo { temp: number; status: string; location: string }
interface AiSearchHeroProps {
  weather: WeatherInfo | null
  isSearching: boolean
  mascotDrag: { x: number; y: number }
  dragContainerRef: RefObject<HTMLDivElement | null>
  mascotBubble: string
  mascotMood: MascotMood
  isDraggingMascot: boolean
  isAiActive: boolean
  t: (key: string) => string
  onPointerDown: (event: PointerEvent<HTMLDivElement>) => void
  onPointerMove: (event: PointerEvent<HTMLDivElement>) => void
  onPointerUp: (event: PointerEvent<HTMLDivElement>) => void
}

export function AiSearchHero({ weather, isSearching, mascotDrag, dragContainerRef, mascotBubble, mascotMood, isDraggingMascot, isAiActive, t, onPointerDown, onPointerMove, onPointerUp }: AiSearchHeroProps) {
  return <><WeatherBadge weather={weather} /><div className="order-2 text-center space-y-2"><h2 className="text-2xl font-black text-neutral-800 dark:text-white flex items-center justify-center gap-2">{isAiActive ? <><Sparkles className="w-6 h-6 text-blue-500 animate-pulse" /> {t('dash.aiTitle') || '코빌원 AI 업무 비서'}</> : (t('dash.searchTitle') || '무엇이든 검색해 보세요')}</h2><p className="text-xs text-neutral-400 dark:text-neutral-500">{isAiActive ? (t('dash.aiDesc') || '실시간 날씨/환율 질문, 재고/지출/결재 대기 요약, 엑셀/이미지 드래그 앤 드롭 첨부 자동 분석까지 대행합니다.') : (t('dash.searchDesc') || '창고 지점, 자재 목록, 인사/회계 사이드바 메뉴 등 코빌원의 모든 위치로 이동할 수 있습니다.')}</p></div><div ref={dragContainerRef} className={`order-3 relative w-full h-[180px] flex items-center justify-center pointer-events-none z-20 transition-transform duration-[800ms] cubic-bezier(0.16,1,0.3,1) will-change-transform ${isSearching ? 'translate-y-[245px] md:translate-x-[min(470px,calc(50%_-_100px))] translate-x-0' : (!isAiActive ? 'translate-y-[82px] md:translate-x-[min(270px,calc(50%_-_100px))] translate-x-0' : 'translate-y-0 translate-x-0')}`}><div onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} style={{ transform: `translate(${mascotDrag.x}px, ${mascotDrag.y}px)` }} className="absolute z-20 cursor-grab active:cursor-grabbing pointer-events-auto"><Mascot3D mascotMood={mascotMood} isDraggingMascot={isDraggingMascot} isSearching={isSearching} mascotDrag={mascotDrag} isAiActive={isAiActive} /></div><div style={{ transform: `translate(${mascotDrag.x}px, ${mascotDrag.y}px)` }} className="absolute top-0 z-10 bg-white/95 dark:bg-neutral-900/95 border border-neutral-200 dark:border-neutral-800 px-5 py-3 rounded-2xl shadow-lg max-w-[280px] pointer-events-none text-center transition-transform duration-75"><p className="text-[11px] font-extrabold text-neutral-800 dark:text-neutral-200 leading-normal whitespace-pre-line">{mascotBubble}</p><div className="absolute bottom-[-6px] left-1/2 -translate-x-1/2 w-3 h-3 bg-white dark:bg-neutral-900 border-r border-b border-neutral-200 dark:border-neutral-800 rotate-45" /></div><svg className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-40 h-40 pointer-events-none overflow-visible">{(mascotDrag.x !== 0 || mascotDrag.y !== 0) && <line x1="0" y1="0" x2={mascotDrag.x} y2={mascotDrag.y} stroke="#3b82f6" strokeWidth="2.5" strokeDasharray="5 5" opacity="0.65" />}</svg></div></>
}

function WeatherBadge({ weather }: { weather: WeatherInfo | null }) {
  if (!weather) return null
  return <div className="order-1 z-10 flex items-center gap-2 bg-white/60 dark:bg-neutral-900/60 backdrop-blur-md px-4 py-2 rounded-full border border-neutral-200/50 dark:border-neutral-800 text-xs font-bold shadow-sm"><span key={`${weather.location}_${weather.temp}`} className="weather-text-fade flex items-center gap-1.5 text-neutral-800 dark:text-neutral-200">{weather.status === '비' && <CloudRain className="w-4 h-4 text-blue-500 animate-bounce" />}{weather.status === '눈' && <CloudSnow className="w-4 h-4 text-sky-400 animate-spin" style={{ animationDuration: '6s' }} />}{weather.status === '흐림' && <Cloud className="w-4 h-4 text-neutral-400 animate-pulse" />}{weather.status === '맑음' && <Sun className="w-4 h-4 text-orange-500 animate-spin" style={{ animationDuration: '10s' }} />}<span>{weather.location || '현재위치'} • {weather.status} {weather.temp}°C</span></span></div>
}
