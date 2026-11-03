# 로드맵 미구현 모듈 — 우선순위 후보 (사장님 선택용)

> 클로드 2026-11-03: `ERP_ROADMAP.md` 96개 중 화면·전용 API 가 **없는** 것(키워드·라우트 대조). 정확한 판정은 `DOC-1` 계약이 다시 확인한다.
> 고르시면 하나씩 "설계 4문서 계약(-D) → 클로드 검수 → 구현 계약" 으로 진행한다.

| 추천 순위 | 모듈 | 왜 이 순서 | 이미 있는 연결점 | 규모 |
|---|---|---|---|---|
| 1 | **외주관리·외주정산** | 제조 고객 핵심 업무. 생산지시·발주·재고가 다 있어 붙이기 쉬움 | `production/orders`, `scm/purchase-orders`, 재고 수불 | M |
| 2 | **원가관리(표준·실제원가)** | MRP·BOM·전표가 다 있어 원가 롤업만 추가하면 손익분석이 진짜가 됨 | `production/bom`, `inventory/valuation`, `finance/journal` | L |
| 3 | **AS·서비스 관리** | 출하·반품·클레임 다음 단계. 시리얼과 같이 하면 좋음 | `orders/returns`, `orders/quality-claims` | M |
| 4 | **시리얼 번호 관리** | 바코드 라우트에 시리얼 검증(SERIAL_COUNT_MISMATCH)이 이미 있음 — 대장만 없음 | `warehouse/barcode`, LOT 추적 | M |
| 5 | **수요예측** | 매출 이력 + MPS 가 있어 예측 → MPS 제안으로 연결 | `production/mps`, 매출 분석 | M |
| 6 | **원천세 신고 자료** | 급여에서 원천징수는 계산됨 — 신고서 양식·집계만 없음 | `hr/payroll`, `hr/filing` | M |
| 7 | **문서관리(사내 문서함)** | 결재 첨부·자산이 흩어져 있음. AI 사내 문서 RAG(금고 검수 "RAG 없음")의 바탕 | `collaboration/assets`, 결재 첨부 | M |
| 8 | **수입관리·통관** | 수출(무역)·신용장·관세 조회 API 가 있음 | `trade/*`, `external-apis/customs` | M |
| 9 | **CRP(능력소요계획)** | MRP·라우팅·설비·교대가 있어 부하 계산 가능 | `production/routing`, `shifts`, `equipment` | M |
| 10 | **도면·ECO** | 제조 고객 중 일부만. BOM 변경 이력과 묶음 | `production/bom` | M |
| 11 | **리스·렌탈 관리** | 자산 대여 화면 일부(`RentalAgingCard`) 있음 | `collaboration/assets` | S~M |
| 12 | **샘플관리** | 영업 CRM 단계와 연결 | `sales/crm` | S |
| 13 | **인증관리(ISO 등)** | QMS 와 연결 | `qms/*` | S |
| 14 | **환경·산업안전** | 법정 기록(중대재해법) 수요 | — | M |
| 15 | **헬프데스크** | 문의(`support`)만 있음 — 티켓 상태·담당 배정 | `support` | S |
| 16 | **POS 연동** | 외부 계약 필요 | — | 계약 후 |
| 17 | **쇼핑몰 연동(쿠팡·네이버·카페24)** | 금고 결정: "유료 계약 검토부터 별도" | — | 계약 후 |
| 18 | **프로젝트(PMS)** | WBS·공수는 있음 — 프로젝트 단위 묶음만 | `hr/wbs-timesheet` | S |
