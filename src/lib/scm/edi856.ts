export interface Edi856AsnHeader {
  asn_number: string
  ship_date: string
  carrier_code: string
  tracking_number: string
  sender_code: string
  receiver_code: string
}

export interface Edi856AsnItem {
  line_number: number
  item_code: string
  item_name: string
  lot_number: string
  shipped_qty: number
  unit_price: number
}

/**
 * ANSI X12 856 (사전 출하 통지서 ASN) 표준 텍스트 파이프라인 생성기
 */
export function generateEdi856AsnText(
  header: Edi856AsnHeader,
  items: Edi856AsnItem[]
): string {
  const timeStr = new Date().toISOString().replace(/[-:T.]/g, '').slice(0, 12)
  
  let ediContent = ''
  // ISA: InterChange Control Header
  ediContent += `ISA*00*          *00*          *ZZ*${header.sender_code.padEnd(15)}*ZZ*${header.receiver_code.padEnd(15)}*${timeStr.slice(2, 8)}*${timeStr.slice(8, 12)}*U*00401*${header.asn_number.padStart(9, '0')}*0*P*>~\n`
  // GS: Functional Group Header
  ediContent += `GS*SH*${header.sender_code}*${header.receiver_code}*${timeStr.slice(0, 8)}*${timeStr.slice(8, 12)}*1*X*004010~\n`
  // ST: Transaction Set Header (856)
  ediContent += `ST*856*0001~\n`
  // BSN: Beginning Segment for Ship Notice
  ediContent += `BSN*00*${header.asn_number}*${header.ship_date.replace(/-/g, '')}*${timeStr.slice(8, 12)}~\n`
  // DTM: Date/Time Reference
  ediContent += `DTM*011*${header.ship_date.replace(/-/g, '')}~\n`
  // HL: Shipment Level
  ediContent += `HL*1**S~\n`
  ediContent += `TD5**2*${header.carrier_code}****${header.tracking_number}~\n`

  // HL: Order & Item Level
  items.forEach((item, idx) => {
    const hlId = idx + 2
    ediContent += `HL*${hlId}*1*I~\n`
    ediContent += `LIN*${item.line_number}*BP*${item.item_code}*LT*${item.lot_number}~\n`
    ediContent += `SN1**${item.shipped_qty}*EA~\n`
  })

  // SE & GE & IEA: Transaction Trailers
  const segmentCount = 6 + items.length * 3
  ediContent += `SE*${segmentCount}*0001~\n`
  ediContent += `GE*1*1~\n`
  ediContent += `IEA*1*${header.asn_number.padStart(9, '0')}~\n`

  return ediContent
}
