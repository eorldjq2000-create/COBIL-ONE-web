import { toast } from 'sonner'
import { parseExcelFile } from '@/lib/excelUtils'

interface UseProductionExcelProps {
  orders: any[]
  apiFetch: any
  loadAll: () => Promise<void>
}

const STATUS_MAP: Record<string, string> = { PLANNED: '계획(대기)', IN_PROGRESS: '생산 중', COMPLETED: '완료' }

export function useProductionExcel({
  orders,
  apiFetch,
  loadAll
}: UseProductionExcelProps) {
  const handleProductionExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    try {
      const data = await parseExcelFile(e)
      if (!data || data.length === 0) {
        toast.error("업로드할 데이터가 없습니다.")
        return
      }
      
      const itemsToUpload: any[] = []
      
      data.forEach((row) => {
        const product_name = String(row['제품명'] || row['product_name'] || '').trim()
        const quantity = Number(row['계획수량'] || row['quantity']) || 0
        const warehouse_id = String(row['창고아이디'] || row['warehouse_id'] || '').trim()
        const status = String(row['상태'] || row['status'] || 'PLANNED').trim()

        if (product_name && quantity > 0) {
          itemsToUpload.push({
            product_name,
            quantity,
            warehouse_id,
            status
          })
        }
      })
      
      if (itemsToUpload.length > 0) {
        const res = await apiFetch('/api/production/orders', {
          method: 'POST',
          body: JSON.stringify({ items: itemsToUpload })
        })
        if (!res.ok) {
          const errData = await res.json()
          throw new Error(errData.error || '엑셀 업로드 실패')
        }
        const result = await res.json()
        toast.success(`총 ${result.count}건의 데이터가 업로드되었습니다.`)
        await loadAll()
      } else {
        toast.error("유효한 데이터(제품명, 계획수량)를 찾을 수 없습니다.")
      }
    } catch (err: any) {
      console.error(err)
      toast.error(err.message || "엑셀 파일 파싱 중 오류가 발생했습니다.")
    }
  }

  const downloadOrdersExcel = async () => {
    const XLSX = await import('xlsx')
    const rows = orders.map(o => ({
      제품명: o.product_name,
      '생산라인/창고': o.warehouse_name || '미지정',
      계획수량: o.planned_qty,
      계획일: o.planned_date,
      상태: STATUS_MAP[o.status] || o.status,
      메모: o.memo || '',
    }))
    const ws = XLSX.utils.json_to_sheet(rows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, '생산지시')
    XLSX.writeFile(wb, `생산지시_${new Date().toISOString().slice(0,10)}.xlsx`)
    toast.success('엑셀 파일이 다운로드되었습니다.')
  }

  return {
    handleProductionExcelUpload,
    downloadOrdersExcel
  }
}
