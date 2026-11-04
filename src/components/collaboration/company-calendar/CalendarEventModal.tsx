import { Calendar as CalendarIcon, Globe, Pencil, Trash2, Video } from 'lucide-react'
import type { CompanyEvent } from '@/hooks/useCompanyEvents'
import { CALENDAR_COLORS, CalendarEventForm } from './types'
import ModalPortal from '@/components/common/ModalPortal'
import { useLanguage } from '@/contexts/LanguageContext'

interface CalendarEventModalProps {
  editingEventId: string | null
  events: CompanyEvent[]
  form: CalendarEventForm
  isOpen: boolean
  onBeginCreate: () => void
  onClose: () => void
  onDelete: (eventId: string) => void
  onEdit: (event: CompanyEvent) => void
  onFormChange: <Key extends keyof CalendarEventForm>(key: Key, value: CalendarEventForm[Key]) => void
  onOpenMeeting: (meetingId: string) => void
  onSave: () => void
  selectedDate: string | null
  t?: (key: string) => string
}

function colorClass(color: string) {
  return color === 'red' ? 'bg-red-500' : color === 'green' ? 'bg-emerald-500' : color === 'orange' ? 'bg-orange-500' : color === 'purple' ? 'bg-purple-600' : 'bg-blue-500'
}

export function CalendarEventModal({
  editingEventId, events, form, isOpen, onBeginCreate, onClose, onDelete, onEdit, onFormChange, onOpenMeeting, onSave, selectedDate, t: propT
}: CalendarEventModalProps) {
  const { t: contextT } = useLanguage()
  const t = propT || contextT
  if (!isOpen) return null
  const selectedDateEvents = events.filter(event => selectedDate && selectedDate >= event.date && selectedDate <= (event.end_date || event.date))

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 w-full max-w-lg sm:max-w-3xl rounded-2xl p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto no-scrollbar">
          <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-3">
            <h3 className="font-bold text-base text-neutral-900 dark:text-white flex items-center gap-2">
              <Globe className="w-5 h-5 text-purple-600" />
              {selectedDate ? t('{date} 일정').replace('{date}', selectedDate) : t('전사 공개 일정 관리')}
            </h3>
            <button onClick={onClose} className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200">✕</button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_1.2fr] gap-6">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-extrabold text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5">
                  <CalendarIcon className="w-4 h-4 text-purple-500" />
                  {t('등록된 일정 ({n}건)').replace('{n}', String(selectedDateEvents.length))}
                </h4>
                <button onClick={onBeginCreate} className="text-[11px] font-bold text-purple-600 hover:underline">{t('+ 신규 작성')}</button>
              </div>
              <div className="space-y-2 max-h-[50vh] sm:max-h-[55vh] overflow-y-auto pr-1 custom-scrollbar">
                {selectedDateEvents.map(event => (
                  <div key={event.id} onClick={() => onEdit(event)} className={`p-3 rounded-xl border transition cursor-pointer flex flex-col gap-1.5 ${editingEventId === event.id ? 'bg-purple-50/80 dark:bg-purple-950/40 border-purple-300 dark:border-purple-800 shadow-sm' : 'bg-neutral-50/60 dark:bg-neutral-800/40 border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800'}`}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${colorClass(event.color)}`} />
                        <span className="font-extrabold text-xs text-neutral-900 dark:text-white truncate">{event.title}</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button onClick={clickEvent => { clickEvent.stopPropagation(); onEdit(event) }} className="p-1 text-blue-500 hover:bg-blue-100 dark:hover:bg-blue-900/50 rounded" title={t('수정')}><Pencil className="w-3.5 h-3.5" /></button>
                        <button onClick={clickEvent => { clickEvent.stopPropagation(); onDelete(event.id) }} className="p-1 text-red-500 hover:bg-red-100 dark:hover:bg-red-900/50 rounded" title={t('삭제')}><Trash2 className="w-3.5 h-3.5" /></button>
                      </div>
                    </div>
                    {event.description && <p className="text-[11px] text-neutral-500 dark:text-neutral-400 line-clamp-2 pl-4">{event.description}</p>}
                    {event.is_meeting && event.meeting_id && (
                      <div className="pt-1 pl-4 flex items-center justify-between">
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-purple-600 dark:text-purple-400"><Video className="w-3 h-3" /> {t('화상회의 연결됨')}</span>
                        <button onClick={clickEvent => { clickEvent.stopPropagation(); onOpenMeeting(event.meeting_id!) }} className="px-2 py-0.5 bg-purple-600 hover:bg-purple-700 text-white text-[10px] font-bold rounded-lg transition">{t('입장하기')}</button>
                      </div>
                    )}
                  </div>
                ))}
                {selectedDateEvents.length === 0 && (
                  <div className="p-6 text-center border border-dashed border-neutral-200 dark:border-neutral-800 rounded-xl text-neutral-400 text-xs font-bold">
                    {t('해당 날짜에 등록된 전사 일정이 없습니다.')}<br />{t('우측 폼에서 새 일정을 추가해 보세요.')}
                  </div>
                )}
              </div>
            </div>
            <div className="sm:border-l sm:border-neutral-200 dark:sm:border-neutral-800 sm:pl-6 space-y-3">
              <h4 className="text-xs font-extrabold text-neutral-700 dark:text-neutral-300">{editingEventId ? t('✏️ 전사 일정 수정') : t('➕ 신규 일정 생성')}</h4>
              <div>
                <label htmlFor="calendareventmodal-input-1" className="block text-xs font-bold text-neutral-500 mb-1">{t('일정 제목 *')}</label>
                <input id="calendareventmodal-input-1" type="text" value={form.title} onChange={event => onFormChange('title', event.target.value)} placeholder={t('예: 2026 하반기 전사 워크숍')} className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm font-medium" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="calendareventmodal-input-2" className="block text-xs font-bold text-neutral-500 mb-1">{t('시작일 *')}</label>
                  <input id="calendareventmodal-input-2" type="date" value={form.startDate} onChange={event => onFormChange('startDate', event.target.value)} className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm" />
                </div>
                <div>
                  <label htmlFor="calendareventmodal-input-3" className="block text-xs font-bold text-neutral-500 mb-1">{t('종료일')}</label>
                  <input id="calendareventmodal-input-3" type="date" value={form.endDate} onChange={event => onFormChange('endDate', event.target.value)} className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm" />
                </div>
              </div>
              <div>
                <label htmlFor="calendareventmodal-textarea-4" className="block text-xs font-bold text-neutral-500 mb-1">{t('상세 내용')}</label>
                <textarea id="calendareventmodal-textarea-4" value={form.description} onChange={event => onFormChange('description', event.target.value)} rows={3} placeholder={t('전사 임직원에게 공유할 상세 장소 및 안내사항')} className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm font-medium" />
              </div>
              <div>
                <span className="block text-xs font-bold text-neutral-500 mb-1">{t('태그 색상')}</span>
                <div className="flex gap-2">
                  {CALENDAR_COLORS.map(color => (
                    <button key={color.id} type="button" onClick={() => onFormChange('color', color.id)} className={`w-7 h-7 rounded-full ${color.className} transition-transform ${form.color === color.id ? 'scale-110 ring-2 ring-purple-500 ring-offset-2' : 'opacity-70'}`} />
                  ))}
                </div>
              </div>
              {!editingEventId && (
                <label className="flex items-center gap-2 cursor-pointer p-2.5 bg-purple-50/50 dark:bg-purple-950/20 border border-purple-200 dark:border-purple-900/50 rounded-xl">
                  <input type="checkbox" checked={form.isMeetingRoom} onChange={event => onFormChange('isMeetingRoom', event.target.checked)} className="w-4 h-4 text-purple-600 rounded focus:ring-purple-500 cursor-pointer" />
                  <Video className="w-4 h-4 text-purple-600 shrink-0" />
                  <span className="text-xs font-bold text-purple-900 dark:text-purple-300">{t('이 일정을 화상회의(채팅룸)로 연결')}</span>
                </label>
              )}
              <div className="flex justify-end gap-2 pt-3 border-t border-neutral-200 dark:border-neutral-800">
                <button onClick={onClose} className="px-4 py-2 text-xs font-bold text-neutral-600 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:bg-neutral-100 transition">{t('취소')}</button>
                <button onClick={onSave} className="px-4 py-2 text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white rounded-xl shadow-sm transition">{editingEventId ? t('수정 완료') : t('전사 일정 등록')}</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  )
}
