import type { JournalFilters } from './types'

export function filterJournalEntries(entries: any[], filters: JournalFilters, today: string) {
  let result = [...entries]
  if (filters.keyword) {
    const keyword = filters.keyword.toLowerCase()
    result = result.filter(entry => [entry.description, entry.client_name, entry.project_name, entry.creator_name].some(value => value?.toLowerCase().includes(keyword)))
  }
  let startDate = filters.startDate
  let endDate = filters.endDate
  if (filters.isRecentWeek) {
    const weekAgo = new Date()
    weekAgo.setDate(weekAgo.getDate() - 7)
    startDate = weekAgo.toISOString().split('T')[0]
    endDate = today
  }
  if (startDate) result = result.filter(entry => entry.date >= startDate)
  if (endDate) result = result.filter(entry => entry.date <= endDate)
  return result.sort((left, right) => {
    const dateDifference = new Date(left.date).getTime() - new Date(right.date).getTime()
    const timeDifference = dateDifference || (new Date(left.created_at || 0).getTime() || 0) - (new Date(right.created_at || 0).getTime() || 0)
    return filters.sortOrder === 'desc' ? -timeDifference : timeDifference
  })
}
