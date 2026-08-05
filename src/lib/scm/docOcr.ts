export interface ParsedBillOfLading {
  bl_number: string
  shipper_name: string
  consignee_name: string
  vessel_name: string
  port_of_loading: string
  port_of_discharge: string
  total_packages: number
  total_weight_kg: number
  confidence_score: number
  warnings: string[]
}

export interface LetterOfCreditTerms {
  lc_number: string
  required_port_of_loading: string
  required_port_of_discharge: string
  max_weight_kg: number
}

/**
 * GCP Document AI B/L 서류 파서 및 L/C 계약 조건 교차 검증 어댑터 (Try-Catch 예외 포착)
 */
export async function parseBillOfLadingOcr(
  rawOcrData: any,
  lcTerms?: LetterOfCreditTerms
): Promise<ParsedBillOfLading> {
  const warnings: string[] = []

  try {
    // Document AI Procurement Parser 추출 데이터 매핑
    const blNumber = rawOcrData?.entities?.find((e: any) => e.type === 'bl_number')?.mentionText || rawOcrData?.bl_number || ''
    const shipper = rawOcrData?.entities?.find((e: any) => e.type === 'shipper')?.mentionText || rawOcrData?.shipper || ''
    const consignee = rawOcrData?.entities?.find((e: any) => e.type === 'consignee')?.mentionText || rawOcrData?.consignee || ''
    const vessel = rawOcrData?.entities?.find((e: any) => e.type === 'vessel_name')?.mentionText || rawOcrData?.vessel_name || ''
    const pol = rawOcrData?.entities?.find((e: any) => e.type === 'port_of_loading')?.mentionText || rawOcrData?.port_of_loading || ''
    const pod = rawOcrData?.entities?.find((e: any) => e.type === 'port_of_discharge')?.mentionText || rawOcrData?.port_of_discharge || ''
    const packages = Number(rawOcrData?.packages || 0)
    const weight = Number(rawOcrData?.weight_kg || 0)
    const confidence = Number(rawOcrData?.confidence || 0.85)

    // 인식률(Confidence Score) 70% 미만 시 경고 포착
    if (confidence < 0.7) {
      warnings.push(`OCR 인식 신뢰도가 낮습니다. (${Math.round(confidence * 100)}%) 수동 확인 필요.`)
    }

    // 필수 필드 누락 검증
    if (!blNumber) warnings.push('B/L 번호(bl_number) 파싱 누락')
    if (!vessel) warnings.push('선박명(vessel_name) 파싱 누락')

    // L/C (신용장) 계약 조건 교차 검증 (Discrepancy Check)
    if (lcTerms) {
      if (pol && lcTerms.required_port_of_loading && !pol.toLowerCase().includes(lcTerms.required_port_of_loading.toLowerCase())) {
        warnings.push(`[L/C 불일치] 선적항 불일치: 서류(${pol}) vs 신용장(${lcTerms.required_port_of_loading})`)
      }
      if (pod && lcTerms.required_port_of_discharge && !pod.toLowerCase().includes(lcTerms.required_port_of_discharge.toLowerCase())) {
        warnings.push(`[L/C 불일치] 양륙항 불일치: 서류(${pod}) vs 신용장(${lcTerms.required_port_of_discharge})`)
      }
      if (weight > lcTerms.max_weight_kg) {
        warnings.push(`[L/C 초과] 중량 초과: 서류(${weight}kg) vs 허용치(${lcTerms.max_weight_kg}kg)`)
      }
    }

    return {
      bl_number: blNumber,
      shipper_name: shipper,
      consignee_name: consignee,
      vessel_name: vessel,
      port_of_loading: pol,
      port_of_discharge: pod,
      total_packages: packages,
      total_weight_kg: weight,
      confidence_score: confidence,
      warnings,
    }
  } catch (err: any) {
    console.error('[Document AI OCR Exception]', err)
    return {
      bl_number: '',
      shipper_name: '',
      consignee_name: '',
      vessel_name: '',
      port_of_loading: '',
      port_of_discharge: '',
      total_packages: 0,
      total_weight_kg: 0,
      confidence_score: 0,
      warnings: [`OCR 파싱 예외 발생: ${err.message}`],
    }
  }
}
