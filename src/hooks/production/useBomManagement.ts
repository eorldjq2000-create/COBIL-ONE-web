"use client"

import { useState } from 'react'
import { toast } from 'sonner'
import { AppUser } from '@/contexts/AuthContext'
import { toKstDateString } from '@/lib/kst'
import { v2AuthFetch } from '@/lib/v2/authFetch'

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export interface BomMaterial {
  name: string
  qty: string | number
  unit: string
  sku_code?: string
}

export interface BomFormType {
  product_name: string
  product_code: string
  unit: string
  warehouse_ids: string[]
  materials: BomMaterial[]
}

export function useBomManagement(appUser: AppUser | null, _warehouses: any[], loadAll: () => Promise<void>, apiFetch?: any) {
  const [boms, setBoms] = useState<any[]>([])
  const [showBomForm, setShowBomForm] = useState(false)
  const [showMoveModal, setShowMoveModal] = useState<{ id: string, warehouse_ids: string[] } | null>(null)
  const [moveModalSelectedIds, setMoveModalSelectedIds] = useState<string[]>([])
  const [expandedBom, setExpandedBom] = useState<string | null>(null)
  const [activeBomWarehouseTab, setActiveBomWarehouseTab] = useState<string>('all')
  const [bomSearchQuery, setBomSearchQuery] = useState('')

  const [bomForm, setBomForm] = useState<BomFormType>({
    product_name: '',
    product_code: '',
    unit: '개',
    warehouse_ids: [],
    materials: [{ name: '', qty: '', unit: 'kg' }],
  })

  const fetcher = apiFetch || v2AuthFetch
  const companyHeader = appUser?.company_code ? { 'x-company-id': appUser.company_code } : {}

  const resolveItemId = async (codeOrId?: string): Promise<string> => {
    const trimmed = (codeOrId || '').trim()
    if (UUID_REGEX.test(trimmed)) return trimmed
    if (trimmed) {
      const res = await fetcher(`/api/v2/r/items?sku=${encodeURIComponent(trimmed)}&limit=1`, { headers: companyHeader })
      if (res.ok) {
        const data = await res.json()
        if (data.rows?.[0]?.id) return data.rows[0].id
      }
    }
    return ''
  }

  const handleBomAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    const validMaterials = bomForm.materials.filter((m) => m.name && m.qty)
    if (!bomForm.product_name || validMaterials.length === 0) {
      toast.error('제품명과 최소 1개 자재를 입력해주세요.')
      return
    }
    if (bomForm.warehouse_ids.length === 0) {
      toast.error('창고를 1개 이상 선택해주세요.')
      return
    }

    try {
      const itemId = await resolveItemId(bomForm.product_code)
      if (!itemId) throw new Error('등록할 품목 UUID를 찾을 수 없습니다.')

      const componentIds = await Promise.all(validMaterials.map((m) => resolveItemId(m.sku_code || m.name)))
      const validFrom = toKstDateString()

      const res = componentIds.every(Boolean)
        ? await fetcher('/api/v2/production/bom-routing', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID(), ...companyHeader },
            body: JSON.stringify({
              action: 'save_bom',
              id: crypto.randomUUID(),
              item_id: itemId,
              revision: 'R1',
              valid_from: validFrom,
              yield_rate: '1',
              components: validMaterials.map((m, idx) => ({
                id: crypto.randomUUID(),
                component_item_id: componentIds[idx],
                quantity: String(Number(m.qty)),
                scrap_rate: '0',
              })),
            }),
          })
        : await fetcher('/api/v2/r/boms', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID(), ...companyHeader },
            body: JSON.stringify({
              item_id: itemId,
              revision: 'R1',
              valid_from: validFrom,
              yield_rate: '1',
            }),
          })

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}))
        throw new Error(errData.error?.message || errData.error || '등록 실패')
      }

      toast.success('BOM이 등록되었습니다.')
      setShowBomForm(false)
      setBomForm({ product_name: '', product_code: '', unit: '개', warehouse_ids: [], materials: [{ name: '', qty: '', unit: 'kg' }] })
      await loadAll()
    } catch (err: unknown) {
      console.error(err)
      toast.error(err instanceof Error ? err.message : '등록 실패')
    }
  }

  return {
    boms, setBoms, showBomForm, setShowBomForm, showMoveModal, setShowMoveModal,
    moveModalSelectedIds, setMoveModalSelectedIds, expandedBom, setExpandedBom,
    activeBomWarehouseTab, setActiveBomWarehouseTab, bomSearchQuery, setBomSearchQuery,
    bomForm, setBomForm, handleBomAdd,
  }
}
