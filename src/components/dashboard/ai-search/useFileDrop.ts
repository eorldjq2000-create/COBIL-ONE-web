import { useState, type DragEvent } from 'react'
import { toast } from 'sonner'

interface UseFileDropOptions {
  parseExcelFile: (file: File) => Promise<unknown[]>
  setSearchQuery: (query: string) => void
}

export function useFileDrop({ parseExcelFile, setSearchQuery }: UseFileDropOptions) {
  const [isDraggingFile, setIsDraggingFile] = useState(false)
  const handleDragOver = (event: DragEvent<HTMLDivElement>) => { event.preventDefault(); setIsDraggingFile(true) }
  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => { event.preventDefault(); setIsDraggingFile(false) }
  const handleDrop = async (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setIsDraggingFile(false)
    const file = event.dataTransfer.files?.[0]
    if (!file) return
    if (isExcelFile(file)) {
      try {
        const rows = await parseExcelFile(file)
        toast.success(`"${file.name}" 엑셀 파일 드롭 수신 완료! (총 ${rows.length}행)`)
        setSearchQuery(`${file.name} 분석하고 등록해줘.`)
      } catch (error) {
        console.error(error)
        toast.error('엑셀 파일 드롭 처리에 실패했습니다.')
      }
      return
    }
    if (file.type.startsWith('image/')) {
      toast.success(`📷 이미지 파일 "${file.name}" 수신 완료! (AI Vision OCR 판독 분석 가동 준비)`)
      setSearchQuery(`첨부된 이미지 "${file.name}" 영수증/명세서 자동 분석해줘.`)
      return
    }
    toast.error('지원되지 않는 파일 형식입니다. 엑셀 파일(.xlsx, .csv) 또는 이미지 파일(.png, .jpg)을 드래그해 주세요.')
  }
  return { isDraggingFile, handleDragOver, handleDragLeave, handleDrop }
}

export function isExcelFile(file: File) {
  return ['.xlsx', '.xls', '.csv'].some((extension) => file.name.toLowerCase().endsWith(extension))
}
