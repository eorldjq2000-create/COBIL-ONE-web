import { useEffect } from 'react'
import type { MascotMood } from '@/components/dashboard/Mascot3D'

interface UseMascotMoodCyclerOptions {
  isDraggingMascot: boolean
  isSearching: boolean
  isAiActive: boolean
  t: (key: string) => string
  setMascotMood: (mood: MascotMood) => void
  setMascotBubble: (message: string) => void
}

export function useMascotMoodCycler({ isDraggingMascot, isSearching, isAiActive, t, setMascotMood, setMascotBubble }: UseMascotMoodCyclerOptions) {
  useEffect(() => {
    if (isDraggingMascot || isSearching) return
    if (!isAiActive) {
      setMascotMood('wave')
      setMascotBubble(t("AI 비서 기능을 이용하시려면 우측의 'AI ON' 버튼을 클릭해 주세요! 🤖💙"))
      return
    }

    const moods: { mood: MascotMood; bubble: string; duration: number }[] = [
      { mood: 'idle', bubble: t('안녕하세요! 오늘도 파이팅! 🤖'), duration: 3500 },
      { mood: 'dance', bubble: t('신나는 하루예요~ 같이 춰요! 💃'), duration: 2800 },
      { mood: 'jump', bubble: t('야호! 창고 데이터 연동 완료! 🎉'), duration: 2200 },
      { mood: 'wave', bubble: t('반갑습니다 대표님! 뭐든지 찾아드려요~ 👋'), duration: 3000 },
      { mood: 'spin', bubble: t('빙글빙글~ 어디 가고 싶으세요? 🌀'), duration: 2000 },
    ]
    let index = 0
    let timerId: ReturnType<typeof setTimeout>
    const run = () => {
      index = (index + Math.floor(Math.random() * moods.length - 1) + 1) % moods.length
      const next = moods[index]
      setMascotMood(next.mood)
      setMascotBubble(next.bubble)
      timerId = setTimeout(run, next.duration + 400)
    }
    timerId = setTimeout(run, 2000)
    return () => clearTimeout(timerId)
  }, [isDraggingMascot, isSearching, isAiActive, t, setMascotMood, setMascotBubble])
}
