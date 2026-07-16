"use client"

import { useEffect, useState } from "react"

export type MascotMood = 'idle' | 'dance' | 'jump' | 'wave' | 'spin' | 'walk'

interface Mascot3DProps {
  mascotMood: MascotMood
  isDraggingMascot: boolean
  isSearching: boolean
  mascotDrag?: { x: number; y: number }
}

const DEFAULT_IMAGES = [
  "그냥서있음.jpeg",
  "오른손패드.jpeg",
  "왼손인사오른손패드.jpeg",
  "왼손인사오른손패드보드탐.jpeg",
  "환영하는느낌.jpeg"
]

export default function Mascot3D({ isDraggingMascot, isSearching, mascotDrag = { x: 0, y: 0 } }: Mascot3DProps) {
  const [randomDefaultImage, setRandomDefaultImage] = useState("")

  // 1. 마운트 시점에 새로고침할 때마다 무작위로 하나의 기본 마스코트 이미지를 배정
  useEffect(() => {
    const randomIndex = Math.floor(Math.random() * DEFAULT_IMAGES.length)
    setRandomDefaultImage(DEFAULT_IMAGES[randomIndex])
  }, [])

  // 2. 스마트 마스코트 이미지 결정 알고리즘
  const getMascotSrc = () => {
    if (isSearching) {
      return "/cobil_mascot/오른쪽밑 가르킴.png"
    }

    const { x, y } = mascotDrag
    // 왼쪽 밑으로 갈 때 (x < -30 && y > 30) -> 오른손인사.jpeg
    if (x < -30 && y > 30) {
      return "/cobil_mascot/오른손인사.jpeg"
    }
    // 오른쪽 밑으로 갈 때 (x > 30 && y > 30) -> 왼손인사.jpeg
    if (x > 30 && y > 30) {
      return "/cobil_mascot/왼손인사.jpeg"
    }

    // 그 외는 새로고침 시 무작위 1개
    return randomDefaultImage ? `/cobil_mascot/${randomDefaultImage}` : "/cobil_mascot/그냥서있음.jpeg"
  }

  const imageSrc = getMascotSrc()

  return (
    <div className="relative w-[130px] h-[130px] flex items-center justify-center pointer-events-none select-none">
      {/* 2D 마스코트 본체 */}
      <img
        src={imageSrc}
        alt="코빌원 마스코트"
        className={`w-full h-full object-contain rounded-2xl bg-white dark:bg-neutral-850 p-1.5 border border-neutral-250/15 dark:border-neutral-800 shadow-md transition-all duration-300 ${
          isDraggingMascot 
            ? "scale-105 rotate-2 shadow-xl cursor-grabbing" 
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
