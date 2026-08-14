import { useMemo } from 'react'
import { defaultDashboardShortcuts } from './dashboardShortcutDefinitions'
import type { DashboardShortcut } from './dashboardTypes'

interface InventoryListShortcutSource {
  list_name: string
  list_id: string
}

export function useDashboardShortcuts(lists: InventoryListShortcutSource[], searchQuery: string) {
  const allShortcuts = useMemo<DashboardShortcut[]>(() => {
    const listShortcuts = lists.map((list) => ({ name: `[창고] ${list.list_name}`, path: `/warehouse/lists/${list.list_id}`, desc: '실시간 자재 내역 및 재고 등록', moduleId: 'core', keywords: ['창고', '자재', '재고', list.list_name] }))
    return [...defaultDashboardShortcuts, ...listShortcuts]
  }, [lists])

  return useMemo(() => findMatchedShortcuts(allShortcuts, searchQuery), [allShortcuts, searchQuery])
}

function findMatchedShortcuts(allShortcuts: DashboardShortcut[], searchQuery: string) {
  if (!searchQuery.trim()) return allShortcuts.slice(0, 3)
  const normalizedQuery = searchQuery.toLowerCase().trim()
  const matches = allShortcuts.filter((shortcut) => {
    const queryMatchesText = (value: string) => value.toLowerCase().includes(normalizedQuery) || normalizedQuery.includes(value.toLowerCase())
    return queryMatchesText(shortcut.name) || queryMatchesText(shortcut.desc) || shortcut.keywords.some((keyword) => queryMatchesText(keyword))
  })
  if (matches.length >= 3) return matches

  const relatedShortcuts = allShortcuts.filter((shortcut) => !matches.some((match) => match.name === shortcut.name) && matches.some((match) => match.moduleId === shortcut.moduleId))
  const result = [...matches, ...relatedShortcuts.slice(0, 3 - matches.length)]
  if (result.length >= 3) return result

  const priorityNames = ['대시보드 홈 / AI 검색', '일정 / 캘린더']
  const fallbackShortcuts = allShortcuts.filter((shortcut) => !result.some((match) => match.name === shortcut.name)).sort((left, right) => getPriority(priorityNames, left.name) - getPriority(priorityNames, right.name))
  return [...result, ...fallbackShortcuts.slice(0, 3 - result.length)]
}

function getPriority(priorityNames: string[], name: string) {
  const index = priorityNames.indexOf(name)
  return index === -1 ? Number.MAX_SAFE_INTEGER : index
}
