"use client"

import { Send, Image as ImageIcon } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext";

/** Message input area for an ongoing meeting */
interface Props {
  newMessage: string
  setNewMessage: (v: string) => void
  isSending: boolean
  onSubmit: (e: React.FormEvent) => void
  onImageUpload: (e: React.ChangeEvent<HTMLInputElement>) => void
}

export function MeetingMessageInput({ newMessage, setNewMessage, isSending, onSubmit, onImageUpload }: Props) {
  const { t } = useLanguage();
  return (
    <div className="bg-white dark:bg-neutral-900 border-t border-neutral-200 dark:border-neutral-800 p-4 shrink-0">
      <form onSubmit={onSubmit} className="flex items-end gap-2">
        <label htmlFor="page-textarea-101" className="shrink-0 p-3 text-neutral-400 hover:text-blue-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl cursor-pointer transition-colors">
          <input 
            type="file" 
            accept="image/*" 
            className="hidden" 
            onChange={onImageUpload}
          />
          <ImageIcon className="w-6 h-6" />
        </label>
        
        <div className="flex-1 bg-neutral-100 dark:bg-neutral-800 rounded-2xl border border-transparent focus-within:border-blue-500 transition-colors overflow-hidden flex items-end">
          <textarea id="page-textarea-101"
            value={newMessage}
            onChange={(e) => setNewMessage(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                onSubmit(e)
              }
            }}
            placeholder={t('메시지를 입력하세요... (Enter로 전송)')}
            className="w-full max-h-32 min-h-[48px] bg-transparent border-none resize-none px-4 py-3 text-sm focus:ring-0 dark:text-white"
            rows={1}
          />
        </div>

        <button
          type="submit"
          disabled={isSending || !newMessage.trim()}
          className="shrink-0 p-3 bg-blue-500 hover:bg-blue-600 text-white rounded-xl disabled:opacity-50 transition-colors"
        >
          <Send className="w-5 h-5" />
        </button>
      </form>
    </div>
  )
}
