import { useState, type ChangeEvent } from 'react'
import { toast } from 'sonner'

interface OcrScanResult {
  ocrData: unknown
}

interface UseJournalOcrScanOptions {
  runOcrScan: (file: File) => Promise<OcrScanResult>
}

export function useJournalOcrScan({ runOcrScan }: UseJournalOcrScanOptions) {
  const [ocrFile, setOcrFile] = useState<File | null>(null)
  const [ocrInitialData, setOcrInitialData] = useState<unknown>(null)

  const openManualForm = () => {
    setOcrFile(null)
    setOcrInitialData(null)
  }

  const clearOcrData = () => {
    setOcrFile(null)
    setOcrInitialData(null)
  }

  const handleOcrFileChange = async (event: ChangeEvent<HTMLInputElement>, onFormOpen: () => void) => {
    const file = event.target.files?.[0]
    if (!file) return
    if (!navigator.onLine) {
      toast.warning('현재 오프라인 상태이므로 AI 자동 인식이 불가능합니다. 수기로 금액을 입력해주세요.', { duration: 5000 })
      setOcrFile(file)
      setOcrInitialData(null)
      onFormOpen()
      event.target.value = ''
      return
    }

    const loadingTexts = ['서버와 통신 중입니다...', 'AI 분석 결과를 기다리고 있습니다...', '거의 다 되었습니다...']
    let textIndex = 0
    toast.loading('영수증을 스캔하는 중입니다...', { id: 'ocr-loading' })
    const loadingInterval = setInterval(() => {
      textIndex = (textIndex + 1) % loadingTexts.length
      toast.loading(loadingTexts[textIndex], { id: 'ocr-loading' })
    }, 2500)

    try {
      const result = await runOcrScan(file)
      toast.dismiss('ocr-loading')
      toast.success('스캔 성공! 내용을 확인 후 등록해주세요.')
      setOcrFile(file)
      setOcrInitialData(result.ocrData)
      onFormOpen()
    } catch (error) {
      console.error(error)
      toast.error(error instanceof Error ? error.message : '영수증 스캔 중 오류가 발생했습니다.', { id: 'ocr-loading' })
    } finally {
      clearInterval(loadingInterval)
      event.target.value = ''
    }
  }

  return { ocrFile, ocrInitialData, openManualForm, clearOcrData, handleOcrFileChange }
}
