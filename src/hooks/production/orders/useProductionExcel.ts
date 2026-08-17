import { toast } from 'sonner'
import { parseExcelFile } from '@/lib/excelUtils'
import { loadExcelJsEngine } from '@/lib/excel/excelEngine'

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
    const ExcelJS = await loadExcelJsEngine('excel-load-prod-orders')
    const workbook = new ExcelJS.Workbook()
    const worksheet = workbook.addWorksheet('생산지시')
    const headers = ['제품명', '생산라인/창고', '계획수량', '계획일', '상태', '메모']
    worksheet.addRow(headers)
    const rows = orders.map(o => [
      o.product_name,
      o.warehouse_name || '미지정',
      o.planned_qty,
      o.planned_date,
      STATUS_MAP[o.status] || o.status,
      o.memo || '',
    ])
    worksheet.addRows(rows)

    const buffer = await workbook.xlsx.writeBuffer()
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
    const url = window.URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `생산지시_${new Date().toISOString().slice(0, 10)}.xlsx`
    a.click()
    window.URL.revokeObjectURL(url)
    toast.success('엑셀 파일이 다운로드되었습니다.')
  }

  return {
    handleProductionExcelUpload,
    downloadOrdersExcel
  }
}
