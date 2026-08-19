import { useEffect, useRef, useState } from 'react'

export function useLandingNavigation() {
  const [step, setStep] = useState(0)
  const [isAnimating, setIsAnimating] = useState(false)
  const [selectedModuleIdx, setSelectedModuleIdx] = useState<number | null>(null)
  const [selectedCoreStrengthIdx, setSelectedCoreStrengthIdx] = useState<number | null>(null)
  const innerScrollRef = useRef<HTMLDivElement>(null)
  const accumulator = useRef(0)
  const touchStartY = useRef(0)
  const isModalOpen = selectedModuleIdx !== null || selectedCoreStrengthIdx !== null

  useEffect(() => {
    if (!isModalOpen) return

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setSelectedModuleIdx(null)
      setSelectedCoreStrengthIdx(null)
    }
    window.addEventListener('keydown', handleEscape)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', handleEscape)
      document.body.style.overflow = ''
    }
  }, [isModalOpen])

  useEffect(() => {
    const animateStepChange = (nextStep: number) => {
      setIsAnimating(true)
      setStep(nextStep)
      setTimeout(() => setIsAnimating(false), 900)
    }
    const handleWheel = (event: WheelEvent) => {
      if (window.innerWidth < 768 || isAnimating) return
      const scrollElement = innerScrollRef.current
      if (step === 2 && scrollElement) {
        const isAtBottom = scrollElement.scrollTop + scrollElement.clientHeight >= scrollElement.scrollHeight - 2
        const isAtTop = scrollElement.scrollTop <= 2
        if ((!isAtBottom && event.deltaY > 0) || (!isAtTop && event.deltaY < 0)) {
          accumulator.current = 0
          scrollElement.scrollTop += event.deltaY
          event.preventDefault()
          return
        }
      }

      event.preventDefault()
      accumulator.current += event.deltaY
      if (Math.abs(accumulator.current) < 120) return

      const nextStep = accumulator.current > 0
        ? Math.min(5, step + 1)
        : Math.max(0, step - 1)
      accumulator.current = 0
      animateStepChange(nextStep)
    }
    const handleTouchStart = (event: TouchEvent) => {
      touchStartY.current = event.touches[0].clientY
    }
    const handleTouchEnd = (event: TouchEvent) => {
      if (window.innerWidth >= 768 || isModalOpen || isAnimating) return
      const target = event.target as HTMLElement | null
      if (target && (target.closest('.custom-scrollbar') || target.closest('[role="dialog"]') || innerScrollRef.current?.contains(target))) {
        return
      }
      const deltaY = touchStartY.current - event.changedTouches[0].clientY
      if (Math.abs(deltaY) <= 50) return
      setStep(previous => Math.max(0, Math.min(5, previous + (deltaY > 0 ? 1 : -1))))
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((event.target as HTMLElement)?.tagName) || isModalOpen || isAnimating) return
      if (event.key === 'ArrowDown' || event.key === 'PageDown' || (event.key === ' ' && !event.shiftKey)) {
        event.preventDefault()
        animateStepChange(Math.min(5, step + 1))
      } else if (event.key === 'ArrowUp' || event.key === 'PageUp' || (event.key === ' ' && event.shiftKey)) {
        event.preventDefault()
        animateStepChange(Math.max(0, step - 1))
      }
    }

    window.addEventListener('wheel', handleWheel, { passive: false })
    window.addEventListener('touchstart', handleTouchStart, { passive: true })
    window.addEventListener('touchend', handleTouchEnd, { passive: true })
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('wheel', handleWheel)
      window.removeEventListener('touchstart', handleTouchStart)
      window.removeEventListener('touchend', handleTouchEnd)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isAnimating, isModalOpen, step])

  return {
    innerScrollRef,
    selectedCoreStrengthIdx,
    selectedModuleIdx,
    setSelectedCoreStrengthIdx,
    setSelectedModuleIdx,
    step,
  }
}
