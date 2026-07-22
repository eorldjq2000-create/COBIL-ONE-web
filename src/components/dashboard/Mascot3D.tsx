"use client"

import { useEffect, useState } from "react"
import { useLanguage } from "@/contexts/LanguageContext";

export type MascotMood = 'idle' | 'dance' | 'jump' | 'wave' | 'spin' | 'walk'

interface Mascot3DProps {
  mascotMood: MascotMood
  isDraggingMascot: boolean
  isSearching: boolean
  mascotDrag?: { x: number; y: number }
  isAiActive?: boolean
}

const DEFAULT_IMAGES = [
  "그냥서있음.png",
  "오른손패드.png",
  "왼손인사오른손패드.png",
  "왼손인사오른손패드보드탐.png",
  "환영하는느낌.png"
]

export default function Mascot3D({ isDraggingMascot, isSearching, mascotDrag = { x: 0, y: 0 }, mascotMood, isAiActive = true }: Mascot3DProps) {
    const { t } = useLanguage();
  const [randomDefaultImage, setRandomDefaultImage] = useState("")

  // 1. 마운트 시점에 새로고침할 때마다 무작위로 하나의 기본 마스코트 이미지를 배정
  useEffect(() => {
    const randomIndex = Math.floor(Math.random() * DEFAULT_IMAGES.length)
    setRandomDefaultImage(DEFAULT_IMAGES[randomIndex])
  }, [])

  // 2. 스마트 마스코트 이미지 결정 알고리즘
  const getMascotSrc = () => {
    // AI 비활성 상태에서 'wave' (버튼 가리킴) 상태이거나,
    // AI 검색이 아닌 일반 검색 모드일 때
    if ((!isAiActive && mascotMood === 'wave') || (isSearching && !isAiActive)) {
      return "https://pub-c0ea6c312c9d4e518561e63f0d97b78b.r2.dev/%EC%BD%94%EB%B9%8C%EC%9B%90/public/cobil_mascot/오른쪽밑 가르킴.png"
    }

    const { x } = mascotDrag
    // 왼쪽으로 갈 때 (x < -20) -> 오른손인사.png
    if (x < -20) {
      return "https://pub-c0ea6c312c9d4e518561e63f0d97b78b.r2.dev/%EC%BD%94%EB%B9%8C%EC%9B%90/public/cobil_mascot/오른손인사.png"
    }
    // 오른쪽으로 갈 때 (x > 20) -> 왼손인사.png
    if (x > 20) {
      return "https://pub-c0ea6c312c9d4e518561e63f0d97b78b.r2.dev/%EC%BD%94%EB%B9%8C%EC%9B%90/public/cobil_mascot/왼손인사.png"
    }

    // 그 외는 새로고침 시 무작위 1개
    return randomDefaultImage ? `https://pub-c0ea6c312c9d4e518561e63f0d97b78b.r2.dev/%EC%BD%94%EB%B9%8C%EC%9B%90/public/cobil_mascot/${randomDefaultImage}` : "https://pub-c0ea6c312c9d4e518561e63f0d97b78b.r2.dev/%EC%BD%94%EB%B9%8C%EC%9B%90/public/cobil_mascot/그냥서있음.png"
  }

  const imageSrc = getMascotSrc()

  return (
    <div className="relative w-[130px] h-[130px] flex items-center justify-center pointer-events-none select-none">
      {/* 2D 마스코트 본체 */}
      <img
        src={imageSrc}
        alt={t('코빌원 마스코트')}
        className={`w-full h-full object-contain drop-shadow-md mix-blend-multiply dark:mix-blend-normal transition-all duration-300 ${
          isDraggingMascot 
            ? "scale-105 rotate-2 drop-shadow-xl cursor-grabbing" 
            : "hover:scale-[1.03] cursor-grab active:scale-[0.98]"
        }`}
      />
      
      {/* 그림자 시각 효과 */}
      <div 
        className={`absolute bottom-0 w-[85%] h-2.5 bg-black/10 dark:bg-black/25 rounded-full blur-[3px] transition-all duration-300 -z-10 ${
          isDraggingMascot ? "scale-90 opacity-60 translate-y-1.5" : "scale-100 opacity-100"
        }`} 
      />
    </div>
  )
}
