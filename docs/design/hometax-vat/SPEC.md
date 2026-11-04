# 홈택스 부가세 자료 자동연동 — SPEC

## 1. 엑셀 저장 수정 (HTAX-0, 독립)
- `SAVE_ITEMS` 항목 zod: `{kind:'SALES'|'PURCHASE', doc_type:'TAX_INVOICE'|'INVOICE'|'CASH_RECEIPT'|'CARD', approval_no?, issue_date(YYYY-MM-DD), counterparty_biz_no?(숫자 10자리), counterparty_name, supply(정수 ≥0), vat(정수), source}` — 알 수 없는 키 거부(strict), 최대 2,000행.
- 문서 id = 결정적 키: 세금계산서·현금영수증은 `approval_no`, 그 외는 `sha256(kind|doc_type|issue_date|biz_no|supply|vat|seq)` (같은 파일 안 같은 행은 seq 로 구분 — `bankRowNormalize` 지문 방식과 같음). `set(merge)` 대신 **이미 있으면 건너뜀** + 결과 `{inserted, duplicates}`.

## 2. 데이터
`Companies/{cc}/VatTransactions/{결정적 id}` 기존 필드 + `source:'EXCEL'|'POPBILL_HOMETAX'|'CARD'`, `period:'2026Q4'`. 설정 `Settings/VatApiConfig.provider` 는 `POPBILL_HOMETAX | EXCEL_ONLY` 로 정리(기존 값 `POPBILL`→`POPBILL_HOMETAX`, `HOMETAX_DIRECT`·`CARD_SCRAPING`→`EXCEL_ONLY` + 카드 자동 포함 — 마이그레이션은 읽기 시 변환, 문서 재작성 없음).

## 3. 팝빌 홈택스 수집 (HTAX-1)
- 공급자 추상화에 `HometaxCollectProvider` 인터페이스 추가: `requestJob(kind, from, to) → jobId`, `getJobState(jobId)`, `search(jobId, page)`. 팝빌 구현 + 목 구현(키 없음·비운영은 목 — TI-2a 의 factory 규칙 그대로).
- 흐름: POST 수집 요청 → 팝빌 비동기 작업 → 상태 폴링(서버, 최대 60초, 넘으면 `job_id` 저장 후 화면이 다시 조회) → 결과 페이지별 저장(결정적 id = 승인번호).
- 회사 사전 조건: 팝빌에 홈택스 인증서/부서사용자 등록 여부 확인 API → 없으면 409 `HOMETAX_CERT_REQUIRED` + 등록 안내 링크(팝빌 팝업 URL API).

## 4. 카드 매입 집계 (HTAX-1)
분기 `CardTransactions` 중 승인·공제 대상(기존 필드 확인 — 없으면 전부 + 화면에서 제외 체크) 합계 → `VatTransactions` 에 `source:'CARD'` 요약 1행/카드사(결정적 id `card|2026Q4|org`).

## 5. API
| 경로 | 동작 |
|---|---|
| POST `/api/finance/vat` `SAVE_ITEMS` | §1 수정 |
| POST `/api/finance/vat/hometax/collect` `{kind, quarter}` | 수집 시작(레이트리밋, 멱등키) |
| GET `/api/finance/vat/hometax/jobs/{jobId}` | 상태·진행·결과 수 |
| POST `/api/finance/vat/card-summary` `{quarter}` | 카드 매입 집계 |
| GET `/api/finance/vat/summary?quarter=` | 출처별 합계·차이 |
권한 `canWriteFinance`, **유료 옵션 없음 403 `ADDON_REQUIRED`**(`docs/design/integration-addons/`, 회사당 월 정액) → 키 없음 409 `PROVIDER_NOT_CONFIGURED`, 연동센터 `hometax` 행: 팝빌 키+인증서 등록 → `CONNECTED '팝빌 홈택스 수집'`, 그 외 `MANUAL '합계표 엑셀 업로드'`.

## 6. 시험
zod(알 수 없는 키·행 수), 재업로드 중복 0, 엑셀+팝빌 같은 승인번호 1건, 작업 폴링 시간 초과 처리, 인증서 미등록 409, 키 없음 409, 카드 집계 분기 경계(KST), provider 값 읽기 시 변환.

## 공통
상태 변경 `/api/*` + firebase-admin·zod·감사·KST, 화면 `t()`(ko.json 만), 파일 ≤199줄, 금액 `원`.
