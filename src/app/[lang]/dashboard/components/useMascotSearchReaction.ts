import { useEffect } from 'react'
import type { MascotMood } from '@/components/dashboard/Mascot3D'
import type { DashboardShortcut } from './dashboardTypes'

interface UseMascotSearchReactionOptions {
  searchQuery: string
  matchedShortcuts: DashboardShortcut[]
  isAiActive: boolean
  isGenerating: boolean
  response: unknown
  setIsSearching: (isSearching: boolean) => void
  setMascotMood: (mood: MascotMood) => void
  setMascotBubble: (message: string) => void
}

export function useMascotSearchReaction({ searchQuery, matchedShortcuts, isAiActive, isGenerating, response, setIsSearching, setMascotMood, setMascotBubble }: UseMascotSearchReactionOptions) {
  useEffect(() => {
    if (!searchQuery.trim()) {
      setIsSearching(false)
      return
    }
    setIsSearching(true)
    const timerId = setTimeout(() => {
      if (isAiActive) {
        if (isGenerating) { setMascotMood('walk'); setMascotBubble('AI 비서가 답변을 생각 중이에요... 🤖💭') }
        else if (response) { setMascotMood('idle'); setMascotBubble('코빌원 AI 비서가 답변을 드렸어요! 🐶💙') }
        else { setMascotMood('walk'); setMascotBubble('엔터를 쳐서 AI에게 물어보세요! 🐾') }
      } else if (matchedShortcuts.length > 0) {
        setMascotMood('wave')
        setMascotBubble('빠른 메뉴를 찾았어요! 🐶💛')
      } else {
        setMascotMood('idle')
        setMascotBubble('일치하는 메뉴가 없네요... 😢\n엔터를 쳐서 AI에게 물어보세요!')
      }
    }, 600)
    return () => {
      clearTimeout(timerId)
      setMascotMood('walk')
      setMascotBubble('메뉴 검색 중... 🐾')
    }
  }, [searchQuery, matchedShortcuts, isAiActive, isGenerating, response, setIsSearching, setMascotMood, setMascotBubble])
}
