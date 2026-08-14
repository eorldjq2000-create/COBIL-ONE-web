import { RotateCw, ZoomIn, ZoomOut } from 'lucide-react'

interface ClientOcrPreviewProps {
  previewUrl: string
  fileType: 'image' | 'pdf' | null
  zoomLevel: number
  rotation: number
  onZoomIn: () => void
  onZoomOut: () => void
  onRotate: () => void
}

export function ClientOcrPreview({
  previewUrl,
  fileType,
  zoomLevel,
  rotation,
  onZoomIn,
  onZoomOut,
  onRotate,
}: ClientOcrPreviewProps) {
  return (
    <div className="w-full md:w-[30%] flex flex-col gap-2 max-h-[250px] md:max-h-[400px] rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-neutral-950 relative overflow-hidden group">
      <div className="absolute top-2 right-2 z-10 flex items-center gap-1 bg-white/90 dark:bg-neutral-900/90 backdrop-blur-sm p-1 rounded-lg shadow-sm opacity-0 group-hover:opacity-100 transition-opacity">
        <button type="button" onClick={onZoomIn} className="p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-md text-neutral-600 dark:text-neutral-300" aria-label="미리보기 확대"><ZoomIn className="w-4 h-4" /></button>
        <button type="button" onClick={onZoomOut} className="p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-md text-neutral-600 dark:text-neutral-300" aria-label="미리보기 축소"><ZoomOut className="w-4 h-4" /></button>
        <button type="button" onClick={onRotate} className="p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-md text-neutral-600 dark:text-neutral-300" aria-label="미리보기 회전"><RotateCw className="w-4 h-4" /></button>
      </div>
      <div className="w-full h-full overflow-auto flex items-center justify-center custom-scrollbar">
        {fileType === 'pdf' ? <iframe src={previewUrl} title="업로드한 명함 미리보기" className="w-full h-[400px] border-0" /> : <img src={previewUrl} alt="업로드한 명함 미리보기" style={{ transform: `scale(${zoomLevel}) rotate(${rotation}deg)`, transformOrigin: 'center' }} className="max-w-none transition-transform duration-200" />}
      </div>
    </div>
  )
}
