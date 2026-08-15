import { AccountModel } from '@/lib/defaultAccounts'

export function getFallbackCategory(categoryList: AccountModel[]): AccountModel | null {
  const fallback = categoryList.find(c => 
    c.name.includes('잡비') || c.name.includes('기타') || c.name.includes('미분류')
  )
  return fallback || categoryList[0] || null
}

export function selectBestAccountCategory(
  recommendedName: string,
  categoryList: AccountModel[]
): AccountModel | null {
  if (!recommendedName || !categoryList.length) return getFallbackCategory(categoryList)

  const cleanTarget = recommendedName.trim().toLowerCase()

  // 1단계: 완전 일치 (Exact Match)
  const exactMatch = categoryList.find(c => c.name.trim().toLowerCase() === cleanTarget)
  if (exactMatch) return exactMatch

  // 2단계: 부분 포함 일치 (Partial Match - 양측 소문자 및 공백 제거 비교)
  const partialMatch = categoryList.find(c => {
    const cleanName = c.name.trim().toLowerCase()
    return cleanName.includes(cleanTarget) || cleanTarget.includes(cleanName)
  })
  if (partialMatch) return partialMatch

  // 3단계: Fallback 안전장치 ('잡비', '기타', '미분류' 검색)
  return getFallbackCategory(categoryList)
}
