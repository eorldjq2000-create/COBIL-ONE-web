export function filterCompanies(
  companies: any[],
  deferredSearchTerm: string,
  filterPremium: boolean,
  filterExpiring: boolean,
  filterExpired: boolean
): any[] {
  let result = companies
  const now = new Date()
  const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000

  if (deferredSearchTerm) {
    result = result.filter(c => 
      c.company_name?.toLowerCase().includes(deferredSearchTerm.toLowerCase()) || 
      c.id.includes(deferredSearchTerm) ||
      c.master_email?.toLowerCase().includes(deferredSearchTerm.toLowerCase())
    )
  }

  if (filterPremium) {
    result = result.filter(c => c.subscriptionStatus === 'ACTIVE')
  }

  if (filterExpiring) {
    result = result.filter(c => {
      if (!c.subscription_end_date) return false
      const exp = c.subscription_end_date.toDate ? c.subscription_end_date.toDate() : new Date(c.subscription_end_date.seconds ? c.subscription_end_date.seconds * 1000 : c.subscription_end_date)
      const diff = exp.getTime() - now.getTime()
      return diff > 0 && diff <= THREE_DAYS_MS
    })
  }

  if (filterExpired) {
    result = result.filter(c => {
      if (c.subscriptionStatus === 'EXPIRED') return true
      if (!c.subscription_end_date) return false
      const exp = c.subscription_end_date.toDate ? c.subscription_end_date.toDate() : new Date(c.subscription_end_date.seconds ? c.subscription_end_date.seconds * 1000 : c.subscription_end_date)
      return exp.getTime() <= now.getTime()
    })
  }

  return result
}

export function sortCompanies(
  filteredCompanies: any[],
  sortField: string,
  sortDirection: 'asc' | 'desc',
  allUsers: any[]
): any[] {
  return [...filteredCompanies].sort((a, b) => {
    let valA = a[sortField] || ''
    let valB = b[sortField] || ''

    if (sortField === 'created_at') {
      valA = a.created_at?.seconds || 0
      valB = b.created_at?.seconds || 0
    } else if (sortField === 'master_email') {
      const masterA = allUsers.find(u => u.uid === a.master_uid)
      const masterB = allUsers.find(u => u.uid === b.master_uid)
      valA = a.master_email || masterA?.email || ''
      valB = b.master_email || masterB?.email || ''
    } else if (sortField === 'planType') {
      valA = a.planType || ''
      valB = b.planType || ''
    }

    if (valA < valB) return sortDirection === 'asc' ? -1 : 1
    if (valA > valB) return sortDirection === 'asc' ? 1 : -1
    return 0
  })
}

export function formatCompanyDate(timestamp: any): string {
  if (!timestamp) return '-'
  const date = timestamp.seconds ? new Date(timestamp.seconds * 1000) : new Date(timestamp)
  if (isNaN(date.getTime())) return '-'
  return date.toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' })
}
