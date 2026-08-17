import { useState } from 'react'
import { toast } from 'sonner'

interface SpeechRecognitionEvent {
  results: {
    [index: number]: {
      [index: number]: {
        transcript: string
      }
    }
  }
}

interface SpeechRecognitionErrorEvent {
  error: string
}

type SpeechRecognitionConstructor = new () => {
  lang: string
  interimResults: boolean
  onstart: (() => void) | null
  onresult: ((event: SpeechRecognitionEvent) => void) | null
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null
  onend: (() => void) | null
  start: () => void
}

interface CustomWindow {
  SpeechRecognition?: SpeechRecognitionConstructor
  webkitSpeechRecognition?: SpeechRecognitionConstructor
}

export function useVoiceInput(setSearchQuery: (query: string) => void) {
  const [isListening, setIsListening] = useState(false)
  const startVoiceInput = () => {
    const customWin = typeof window !== 'undefined' ? (window as unknown as CustomWindow) : undefined
    const VoiceRecognition = customWin?.SpeechRecognition || customWin?.webkitSpeechRecognition
    if (!VoiceRecognition) {
      toast.error('사용 중인 브라우저는 음성 인식을 지원하지 않거나 보안(HTTPS) 환경이 아닙니다.')
      return
    }
    try {
      const recognition = new VoiceRecognition()
      recognition.lang = 'ko-KR'
      recognition.interimResults = false
      recognition.onstart = () => { setIsListening(true); toast.info('🎙️ 말씀하세요! 음성을 듣는 중입니다...') }
      recognition.onresult = event => { const transcript = event.results[0][0].transcript; setSearchQuery(transcript); toast.success(`음성 인식 성공: "${transcript}"`); setIsListening(false) }
      recognition.onerror = event => { console.error('Speech recognition error:', event.error); toast.error('마이크 권한을 허용해 주세요.'); setIsListening(false) }
      recognition.onend = () => setIsListening(false)
      recognition.start()
    } catch (error) {
      console.error(error)
      toast.error('마이크 권한을 허용해 주세요.')
      setIsListening(false)
    }
  }
  return { isListening, startVoiceInput }
}
