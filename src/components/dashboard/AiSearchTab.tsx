"use client"

import { useMemo } from "react"
import { Cloud, CloudRain, CloudSnow, Sun, Paperclip, X, Search, Lock, ArrowDown } from "lucide-react"
import Mascot3D, { MascotMood } from "@/components/dashboard/Mascot3D"
import { toast } from "sonner"

interface AiSearchTabProps {
  weather: { temp: number; status: string; location: string } | null
  isSearching: boolean
  mascotDrag: { x: number; y: number }
  dragContainerRef: React.RefObject<HTMLDivElement | null>
  handlePointerDown: (e: React.PointerEvent<HTMLDivElement>) => void
  handlePointerMove: (e: React.PointerEvent<HTMLDivElement>) => void
  handlePointerUp: (e: React.PointerEvent<HTMLDivElement>) => void
  mascotBubble: string
  mascotMood: MascotMood
  isDraggingMascot: boolean
  fileInputRef: React.RefObject<HTMLInputElement | null>
  searchQuery: string
  setSearchQuery: (val: string) => void
  matchedShortcuts: any[]
  handleShortcutClick: (shortcut: any) => void
  appUser: any
}

export default function AiSearchTab({
  weather,
  isSearching,
  mascotDrag,
  dragContainerRef,
  handlePointerDown,
  handlePointerMove,
  handlePointerUp,
  mascotBubble,
  mascotMood,
  isDraggingMascot,
  fileInputRef,
  searchQuery,
  setSearchQuery,
  matchedShortcuts,
  handleShortcutClick,
  appUser
}: AiSearchTabProps) {

  // Cache weather particle attributes locally within this component to prevent Math.random rerendering stutter
  const rainParticles = useMemo(() => {
    return Array.from({ length: 30 }).map((_, i) => ({
      left: Math.random() * 100,
      top: -50 + Math.random() * 20,
      delay: Math.random() * 1.5,
      duration: 0.6 + Math.random() * 0.4
    }))
  }, [])

  const snowParticles = useMemo(() => {
    return Array.from({ length: 30 }).map((_, i) => ({
      left: Math.random() * 100,
      top: -30 + Math.random() * 20,
      delay: Math.random() * 3,
      duration: 2.5 + Math.random() * 1.5,
      scale: 0.5 + Math.random() * 0.7
    }))
  }, [])

  const mistLayers = useMemo(() => {
    return Array.from({ length: 4 }).map((_, i) => ({
      left: Math.random() * 80,
      top: Math.random() * 80,
      width: 180 + Math.random() * 220,
      height: 120 + Math.random() * 120,
      delay: i * 2.5
    }))
  }, [])

  const sunSparkles = useMemo(() => {
    return Array.from({ length: 25 }).map((_, i) => ({
      left: Math.random() * 100,
      top: 20 + Math.random() * 65,
      delay: Math.random() * 4.5,
      duration: 3.5 + Math.random() * 2.0,
      scale: 0.4 + Math.random() * 0.8
    }))
  }, [])

  return (
    <div className="relative w-full flex-1 flex flex-col items-center justify-start p-8 pt-16 transition-all duration-300">
      
      {/* Weather Animated Backgrounds */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden z-0">
        {weather?.status === '비' && rainParticles.map((p, i) => (
          <div key={`rain-${i}`} className="rain-line" style={{ left: `${p.left}%`, top: `${p.top}px`, animationDelay: `${p.delay}s`, animationDuration: `${p.duration}s` }} />
        ))}
        {weather?.status === '눈' && snowParticles.map((p, i) => (
          <div key={`snow-${i}`} className="snow-dot" style={{ left: `${p.left}%`, top: `${p.top}px`, animationDelay: `${p.delay}s`, animationDuration: `${p.duration}s`, transform: `scale(${p.scale})` }} />
        ))}
        {weather?.status === '흐림' && mistLayers.map((p, i) => (
          <div key={`mist-${i}`} className="mist-cloud-layer" style={{ left: `${p.left}%`, top: `${p.top}%`, width: `${p.width}px`, height: `${p.height}px`, animationDelay: `${p.delay}s` }} />
        ))}
        {weather?.status === '맑음' && (
          <>
            <div className="absolute top-10 right-10 w-64 h-64 bg-orange-200/15 dark:bg-orange-500/5 rounded-full filter blur-3xl animate-pulse" />
            {sunSparkles.map((p, i) => (
              <div 
                key={`sparkle-${i}`} 
                className="sun-sparkle" 
                style={{ 
                  left: `${p.left}%`, 
                  top: `${p.top}%`, 
                  animationDelay: `${p.delay}s`, 
                  animationDuration: `${p.duration}s`, 
                  transform: `scale(${p.scale})` 
                }} 
              />
            ))}
          </>
        )}
      </div>

      <div className="w-full max-w-4xl flex flex-col items-center justify-center space-y-3 z-10">
        {weather && (
          <div className="z-10 flex items-center gap-2 bg-white/60 dark:bg-neutral-900/60 backdrop-blur-md px-4 py-2 rounded-full border border-neutral-200/50 dark:border-neutral-800 text-xs font-bold text-neutral-800 dark:text-neutral-200 shadow-sm">
            <span key={`${weather.location}_${weather.temp}_${weather.status}`} className="weather-text-fade">
              {weather.status === '비' && <CloudRain className="w-4 h-4 text-blue-500 animate-bounce" />}
              {weather.status === '눈' && <CloudSnow className="w-4 h-4 text-sky-400 animate-spin" style={{ animationDuration: '6s' }} />}
              {weather.status === '흐림' && <Cloud className="w-4 h-4 text-neutral-400 animate-pulse" />}
              {weather.status === '맑음' && <Sun className="w-4 h-4 text-orange-500 animate-spin" style={{ animationDuration: '10s' }} />}
              <span className="ml-1">{weather.location || "서울시 중구"} • {weather.status} {weather.temp}°C</span>
            </span>
          </div>
        )}

        <div className="text-center space-y-2">
          <h2 className="text-2xl font-black text-neutral-800 dark:text-white flex items-center justify-center gap-2">
            무엇이든 검색해 보세요
          </h2>
          <p className="text-xs text-neutral-400 dark:text-neutral-500">
            창고 지점, 자재 목록, 인사/회계 사이드바 메뉴 등 코빌원의 모든 위치로 이동할 수 있습니다.
          </p>
        </div>

        <div className={`relative flex flex-col items-center justify-center w-full max-w-md mt-1 -mb-[72px] transition-all duration-[1300ms] ease-in-out z-20 ${
          isSearching ? "translate-y-[390px] translate-x-0 scale-90" : "translate-x-0 translate-y-0"
        }`}>
          
          <svg className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-40 h-40 pointer-events-none overflow-visible">
            {(mascotDrag.x !== 0 || mascotDrag.y !== 0) && (
              <path
                d={`M 80 80 Q ${80 + mascotDrag.x / 2} ${80 + mascotDrag.y / 2} ${80 + mascotDrag.x} ${80 + mascotDrag.y}`}
                stroke="#3b82f6"
                strokeWidth="3.5"
                strokeDasharray="4 4"
                fill="transparent"
                className="opacity-70"
              />
            )}
          </svg>

          <div 
            ref={dragContainerRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            style={{
              transform: `translate(${mascotDrag.x}px, ${mascotDrag.y}px) scale(${1 + Math.min(0.2, Math.hypot(mascotDrag.x, mascotDrag.y) / 450)})`,
              touchAction: 'none'
            }}
            className="relative cursor-grab active:cursor-grabbing select-none flex flex-col items-center justify-center"
          >
            <div className="relative -mb-4 bg-white dark:bg-neutral-800 px-4 py-2.5 rounded-2xl shadow-lg text-xs font-bold text-neutral-800 dark:text-neutral-100 border border-neutral-100 dark:border-neutral-700 text-center leading-snug max-w-[340px] select-none pointer-events-none whitespace-normal break-keep">
              {mascotBubble}
              <div className="absolute -bottom-[7px] left-1/2 -translate-x-1/2 w-3 h-3 bg-white dark:bg-neutral-800 border-r border-b border-neutral-100 dark:border-neutral-700 rotate-45" />
            </div>

            <Mascot3D 
              mascotMood={mascotMood} 
              isDraggingMascot={isDraggingMascot} 
              isSearching={isSearching} 
            />
          </div>
        </div>

        {/* AI Search Bar */}
        <div className="w-full max-w-4xl space-y-2.5">
          <div className="relative bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-lg p-2.5 flex items-center gap-3 focus-within:ring-2 focus-within:ring-blue-500/50 transition-all">
            <input 
              type="file" 
              ref={fileInputRef} 
              className="hidden" 
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) toast.success(`파일 "${file.name}"이 선택되었습니다.`);
              }}
            />
            <button 
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition-colors shrink-0 text-neutral-500 hover:text-neutral-700"
              title="파일 첨부"
            >
              <Paperclip className="w-5.5 h-5.5" />
            </button>

            <input 
              type="text" 
              placeholder="지점명, 자재 창고명, 메뉴이름(회계/BOM/급여 등)을 입력하세요..." 
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="flex-1 bg-transparent p-2 text-sm text-neutral-800 dark:text-neutral-100 focus:outline-none"
            />

            {searchQuery.trim() !== "" && (
              <button 
                onClick={() => setSearchQuery("")}
                className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition-colors shrink-0 text-neutral-400 hover:text-neutral-600"
                title="지우기"
              >
                <X className="w-4 h-4" />
              </button>
            )}

            <button 
              onClick={() => {
                if (matchedShortcuts.length > 0) {
                  handleShortcutClick(matchedShortcuts[0]);
                }
              }}
              className="p-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl transition-colors shrink-0 shadow-md shadow-blue-500/20"
              title="검색"
            >
              <Search className="w-4 h-4" />
            </button>
          </div>

          {/* Suggestions */}
          <div className="space-y-2 w-full">
            <span className="text-[11px] font-bold text-neutral-400 dark:text-neutral-500 uppercase tracking-wider block text-center sm:text-left">
              {searchQuery.trim() ? "검색 결과" : "추천 빠른 가기"}
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 w-full">
              {matchedShortcuts.slice(0, 6).map((shortcut) => {
                const isLocked = shortcut.moduleId !== "core" && !(appUser?.activeModules?.[shortcut.moduleId]?.status === "ACTIVE")
                return (
                  <button
                    key={shortcut.name}
                    onClick={() => handleShortcutClick(shortcut)}
                    className="bg-white/80 dark:bg-neutral-900/60 hover:bg-white dark:hover:bg-neutral-900 border border-neutral-200/60 dark:border-neutral-800 p-3 rounded-xl text-left transition-all hover:scale-[1.02] flex items-center justify-between gap-2 shadow-sm"
                  >
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-neutral-850 dark:text-neutral-200 truncate block">
                        {shortcut.name}
                      </span>
                      <span className="text-[10px] text-neutral-400 dark:text-neutral-500 truncate block mt-0.5">
                        {shortcut.desc}
                      </span>
                    </div>
                    {isLocked ? (
                      <Lock className="w-3.5 h-3.5 text-orange-500 shrink-0 bg-orange-100 dark:bg-orange-950/50 p-0.5 rounded" />
                    ) : (
                      <ArrowDown className="w-3 h-3 text-blue-500 -rotate-90 shrink-0" />
                    )}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
