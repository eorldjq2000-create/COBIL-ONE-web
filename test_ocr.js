const { getAdminDb } = require('./src/lib/firebase-admin');
const fetch = require('node-fetch'); // Next.js polyfills this, but let's just use native fetch if node 18+
const adminDb = getAdminDb();

async function testOcr() {
  const doc = await adminDb.collection('system_config').doc('global_apis').get();
  const apiKeys = doc.data();
  const upstageKey = apiKeys.upstage_key;

  const systemPrompt = You are an expert financial ledger OCR parser for South Korea enterprise ERPs.
Analyze the raw OCR text and extract structured JSON matching the following schema EXACTLY.

[Extraction Rules]
1. Read Korean and English text verbatim. DO NOT infer or invent any information not present in the image.
2. If a field is unreadable, cut off, or missing, set its value to null.
3. Clean numeric fields: Strip currency symbols (\, 원), commas (,), and text. Convert total_amount, supply_amount, and vat_amount to purely numbers (e.g., 15000). For bank deposit/withdrawal slips (입출금전표), extract the main transaction amount as total_amount.
4. Business Number format: Keep hyphens if present, or format as 10 digits (e.g., "123-45-67890").
5. Date format: Standardize approved_at to "YYYY-MM-DD HH:mm:ss". If time is missing, default to "YYYY-MM-DD 00:00:00".
6. Account Mapping Rule: Recommend the most appropriate Korean accounting category (recommended_account_category) based on the store name and business type:
   - Restaurants, Cafes, Bakeries -> "복리후생비"
   - Taxis, Gas Stations, Parking, Trains, Flights -> "여비교통비"
   - Office supplies, Couriers, Printing -> "소모품비"
   - Marts, Convenience Stores (General items) -> "잡비"
   - Gift items, High-end restaurants -> "접대비"
7. For Bank Slips (입금/출금전표): Use the Bank Name (e.g., IBK기업은행, KB국민은행) as the \store_name\.

[Output JSON Format]
{
  "store_name": "상호명 또는 은행명 (e.g., 스타벅스 강남점, IBK기업은행, 없으면 null)",
  "business_number": "사업자등록번호 10자리 (없으면 null)",
  "approved_at": "결제일시 (YYYY-MM-DD HH:mm:ss, 없으면 null)",
  "total_amount": 숫자 (총 결제금액, 없으면 0),
  "supply_amount": 숫자 (공급가액, 없으면 0),
  "vat_amount": 숫자 (부가세, 없으면 0),
  "approval_number": "승인번호 (없으면 null)",
  "transaction_type": "IN 또는 OUT (입금/통장입금/돈받은내역은 'IN', 일반 영수증/출금/지출은 'OUT')",
  "payment_method": "CASH 또는 BANK 또는 CARD (현금/현금영수증은 'CASH', 계좌이체/통장거래는 'BANK', 신용/체크/법인카드는 'CARD')",
  "recommended_account_category": "추천 계정과목 (e.g., 복리후생비, 여비교통비, 소모품비, 접대비, 지급수수료 등)",
  "summary_report": "장부 적요 요약문 (작성 공식: [상호명/은행명] 결제수단 금액원 거래유형 처리건, 예: '[IBK기업은행] 보통예금 100,000원 입금 처리건'. 단, 금액이 0원인 경우 '[상호명] 금액 확인 필요 (검수대기)'로 작성)"
}

Do not include any conversational text or markdown code blocks outside the JSON object.;

  const extractedText = 신용카드 매출전표
[상호] 어나더클래스
[대표자명] 이의균 [TEL] 010-3612-8285
[사업자등록번호] 409-66-00483
[주소] 경기도 성남시 분당구
2월 학원비 청구서
중등심화반 10,000원
코로나휴원차감 -2,000원
합계 8,000원
학생 이름 : 강사람
수강 기간 : 2024-02-01 ~ 2024-02-29
교습 과목 : 영어, 수학
*** 신용 승인 정보 ***
매입사 : 신한카드
카드번호 : **** - **** - **** - 0000
승인금액 : 8,000원
승인일시 : 2024-01-15 10:07:46
승인번호 : 36885812
할부개월 : 일시불
시스템제공 : 어나더클래스 www.anotherclass.co.kr;

  const res = await fetch('https://api.upstage.ai/v1/solar/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': Bearer 
    },
    body: JSON.stringify({
      model: 'solar-pro',
      response_format: { type: "json_object" },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: Extract the requested JSON from this text:\n\n }
      ]
    })
  });

  const json = await res.json();
  console.log(JSON.stringify(json, null, 2));
}

testOcr().catch(console.error);
