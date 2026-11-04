import { auth } from '@/lib/firebase'
import { toast } from 'sonner'
import { exportToCsv } from '@/lib/exportCsv'

export async function updateCompanyApi(companyId: string, updates: any): Promise<void> {
  try {
    const token = await auth.currentUser?.getIdToken()
    const res = await fetch(`/api/admin/companies/${companyId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({ action: 'UPDATE', updates })
    })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      throw new Error(data.error || '기업 정보 수정 실패')
    }
    toast.success('기업 정보가 업데이트 되었습니다.')
  } catch (error: any) {
    console.error('Update failed', error)
    toast.error(error.message || '오류가 발생했습니다.')
  }
}

export async function updateUserApi(uid: string, updates: any): Promise<void> {
  try {
    const token = await auth.currentUser?.getIdToken()
    const res = await fetch(`/api/admin/users/${uid}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify(updates)
    })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      throw new Error(data.error || '회원 정보 수정 실패')
    }
    toast.success('회원 정보가 업데이트 되었습니다.')
  } catch (error: any) {
    console.error('Update failed', error)
    toast.error(error.message || '오류가 발생했습니다.')
  }
}

export async function renameCompanyApi(company: any): Promise<void> {
  const newName = window.prompt(`[${company.company_name}] 기업의 새로운 이름을 입력하세요:`, company.company_name)
  if (!newName || newName.trim() === '' || newName === company.company_name) return

  try {
    const token = await auth.currentUser?.getIdToken()
    const res = await fetch(`/api/admin/companies/${company.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({ action: 'RENAME', company_name: newName.trim() })
    })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      throw new Error(data.error || '이름 변경 실패')
    }
    toast.success('기업 이름이 성공적으로 변경되었습니다.')
  } catch (error: any) {
    console.error('Update company name failed', error)
    toast.error(error.message || '이름 변경에 실패했습니다.')
  }
}

export function exportCompaniesCsv(filteredCompanies: any[]): void {
  const headers = ['id', 'company_name', 'master_email', 'planType', 'subscriptionStatus', 'maxStaff', 'created_at']
  exportToCsv('companies_export.csv', filteredCompanies, headers)
}
