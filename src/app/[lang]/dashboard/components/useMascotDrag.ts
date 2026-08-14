import { useRef, useState, type PointerEvent } from 'react'

interface MascotPosition {
  x: number
  y: number
}

export function useMascotDrag(setMascotBubble: (message: string) => void) {
  const [mascotDrag, setMascotDrag] = useState<MascotPosition>({ x: 0, y: 0 })
  const [isDraggingMascot, setIsDraggingMascot] = useState(false)
  const dragStartRef = useRef<MascotPosition>({ x: 0, y: 0 })
  const dragContainerRef = useRef<HTMLDivElement>(null)
  const animationFrameRef = useRef<number | null>(null)

  const handlePointerDown = (event: PointerEvent) => {
    event.preventDefault()
    setIsDraggingMascot(true)
    dragStartRef.current = { x: event.clientX - mascotDrag.x, y: event.clientY - mascotDrag.y }
    setMascotBubble('앗, 늘어나기 직전이에요! 😮')
    if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current)
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const handlePointerMove = (event: PointerEvent) => {
    if (!isDraggingMascot) return
    const nextPosition = { x: event.clientX - dragStartRef.current.x, y: event.clientY - dragStartRef.current.y }
    setMascotDrag(nextPosition)
    setMascotBubble(Math.hypot(nextPosition.x, nextPosition.y) > 120 ? '으아아~ 늘어나요!! 🤪' : '당겨지네요! 끈적해요! 💥')
  }

  const handlePointerUp = (event: PointerEvent) => {
    if (!isDraggingMascot) return
    setIsDraggingMascot(false)
    event.currentTarget.releasePointerCapture(event.pointerId)
    setMascotBubble('통~ 🏐')
    let { x, y } = mascotDrag
    let velocityX = 0
    let velocityY = 0

    const tick = () => {
      velocityX = (velocityX - x * 0.12) * 0.82
      velocityY = (velocityY - y * 0.12) * 0.82
      x += velocityX
      y += velocityY
      setMascotDrag({ x, y })
      if (Math.hypot(x, y) > 0.3 || Math.hypot(velocityX, velocityY) > 0.3) animationFrameRef.current = requestAnimationFrame(tick)
      else {
        setMascotDrag({ x: 0, y: 0 })
        setMascotBubble('후유... 안전하게 돌아왔어요! 😵')
      }
    }
    animationFrameRef.current = requestAnimationFrame(tick)
  }

  return { mascotDrag, isDraggingMascot, dragContainerRef, handlePointerDown, handlePointerMove, handlePointerUp }
}
