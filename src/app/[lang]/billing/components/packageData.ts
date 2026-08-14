export interface AiTokenPackage {
  id: string
  tokens: number
  name: string
  price: number
  desc: string
  originalPrice?: number
  discountRate?: number
}

export const DEFAULT_AI_TOKEN_PACKAGES: AiTokenPackage[] = [
  { id: 'priceAi10k', tokens: 10000, name: '베이직 팩 (10,000 Tokens)', price: 15000, desc: '간단한 영수증 스캔 및 조회용 (단건 충전)' },
  { id: 'priceAi50k', tokens: 50000, name: '스마트 팩 (50,000 Tokens)', price: 60000, desc: '매일 영수증 스캔하는 중소규모 기업용 (가성비)' },
  { id: 'priceAi100k', tokens: 100000, name: '프로 팩 (100,000 Tokens)', price: 105000, desc: 'RAG 및 대량 영수증 스캔을 위한 대용량 팩' },
]

export function getConfiguredAiTokenPackages(pricing: any): AiTokenPackage[] {
  return DEFAULT_AI_TOKEN_PACKAGES.map(packageOption => {
    const discountRate = pricing[`discount${packageOption.id.replace('price', '')}`] || 0
    const originalPrice = pricing[packageOption.id] ?? packageOption.price
    return {
      ...packageOption,
      originalPrice,
      discountRate,
      price: originalPrice * (1 - discountRate / 100),
    }
  })
}
