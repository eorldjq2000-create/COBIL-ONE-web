"use client"

import type React from "react"
import type { Item, EditableItemField } from "@/hooks/useItemTable"

interface UseItemTableInteractionsParams {
  paginatedItems: Item[]
  selectedItemIds: Set<string>
  setSelectedItemIds: (s: Set<string>) => void
  lastSelectedId: string | null
  setEditingId: (id: string | null) => void
  editField: EditableItemField | null
  setEditField: (field: EditableItemField | null) => void
  editValue: string
  setEditValue: (v: string) => void
  handleSaveEdit: (item: Item, field: EditableItemField | null, value: string) => void
}

export function useItemTableInteractions({
  paginatedItems,
  selectedItemIds,
  setSelectedItemIds,
  lastSelectedId,
  setEditingId,
  editField,
  setEditField,
  editValue,
  setEditValue,
  handleSaveEdit,
}: UseItemTableInteractionsParams) {
  const handleDoubleClick = (item: Item, field: EditableItemField | null) => {
    setEditingId(item.item_id)
    setEditField(field)
    setEditValue(String((field && item[field]) || ""))
  }

  const handleKeyDown = (e: React.KeyboardEvent, item: Item) => {
    if (e.key === "Enter") handleSaveEdit(item, editField, editValue)
    else if (e.key === "Escape") {
      setEditingId(null)
      setEditField(null)
    }
  }

  const handleRowClick = (e: React.MouseEvent, itemId: string) => {
    if (e.shiftKey && lastSelectedId) {
      e.preventDefault()
      const ids = paginatedItems.map(i => i.item_id)
      const startIdx = ids.indexOf(lastSelectedId)
      const endIdx = ids.indexOf(itemId)
      if (startIdx !== -1 && endIdx !== -1) {
        const range = ids.slice(Math.min(startIdx, endIdx), Math.max(startIdx, endIdx) + 1)
        const newSelected = new Set(selectedItemIds)
        range.forEach(id => newSelected.add(id))
        setSelectedItemIds(newSelected)
      }
    }
  }

  return {
    handleDoubleClick,
    handleKeyDown,
    handleRowClick,
  }
}
