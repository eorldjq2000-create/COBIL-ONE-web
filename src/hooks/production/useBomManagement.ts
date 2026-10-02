"use client"

import { useState } from 'react'
import { toast } from 'sonner'
import { AppUser } from '@/contexts/AuthContext'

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

export function useBomManagement(appUser: AppUser | null, warehouses: any[], loadAll: () => Promise<void>, apiFetch?: any) {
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
    materials: [{ name: '', qty: '', unit: 'kg' }] 
  })

  const handleBomAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    const validMaterials = bomForm.materials.filter(m => m.name && m.qty)
    if (!bomForm.product_name || validMaterials.length === 0) { toast.error('제품명과 최소 1개 자재를 입력해주세요.'); return }
    if (bomForm.warehouse_ids.length === 0) { toast.error('창고를 1개 이상 선택해주세요.'); return }
    
    try {
      const isAll = bomForm.warehouse_ids.includes('ALL')
      const whNames = isAll ? '전체 공용' : warehouses.filter(w => bomForm.warehouse_ids.includes(w.id)).map(w => w.name).join(', ')
      
      const res = await apiFetch('/api/production/bom', {
        method: 'POST',
        body: JSON.stringify({
          product_name: bomForm.product_name,
          product_code: bomForm.product_code,
          unit: bomForm.unit,
          warehouse_ids: bomForm.warehouse_ids,
          warehouse_name: whNames,
          materials: validMaterials.map(m => ({
            name: m.name,
            qty: Number(m.qty),
            unit: m.unit,
            ...(m.sku_code ? { sku_code: m.sku_code } : {})
          }))
        })
      })

      if (!res.ok) {
        const errData = await res.json()
        throw new Error(errData.error || '등록 실패')
      }

      toast.success('BOM이 등록되었습니다.')
      setShowBomForm(false)
      setBomForm({ product_name: '', product_code: '', unit: '개', warehouse_ids: [], materials: [{ name: '', qty: '', unit: 'kg' }] })
      await loadAll()
    } catch (e: any) { console.error(e); toast.error(e.message || '등록 실패') }
  }

  return {
    boms,
    setBoms,
    showBomForm,
    setShowBomForm,
    showMoveModal,
    setShowMoveModal,
    moveModalSelectedIds,
    setMoveModalSelectedIds,
    expandedBom,
    setExpandedBom,
    activeBomWarehouseTab,
    setActiveBomWarehouseTab,
    bomSearchQuery,
    setBomSearchQuery,
    bomForm,
    setBomForm,
    handleBomAdd
  }
}
