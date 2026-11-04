# 🗺️ 코빌원 ERP/MES 전체 로드맵 및 개발 진행 현황 (ERP & MES Module Roadmap)

이 문서는 코빌원(COBILONE)의 최종 진화형 제조/유통 ERP 및 MES 청사진의 전체 모듈 구성과 현재 개발 진행 상황을 영구 기록하여, 언제 어디서든 추적할 수 있도록 관리하는 마스터 명세서입니다.

---

## 📊 1. 전체 진행률 요약 (Summary of Progress)

* **총 모듈 수**: 95개
* **완료된 핵심 모듈**: 73개 (대기: 22개)
* **현재 수치 진행률**: **약 77%**
* **실제 체감 완성도**: **50% 이상** (기본 DB 설계, 결제 API, 공통 레이아웃, 권한 등 Core 인프라 구축이 완료되었기 때문입니다.)

---

## 🗂️ 2. 96개 모듈별 세부 진행 현황

| 분류 | 모듈명 | 진행 상태 | 세부 구현 설명 |
| :--- | :--- | :---: | :--- |
| **생산 및 물류** | 기준정보 | 🟢 완료 | UI: src/app/[lang]/scm/page.tsx, API: /api/scm/route.ts |
|  | 영업관리 | 🟢 완료 | UI: src/app/[lang]/sales/page.tsx, API: /api/sales/route.ts |
|  | 견적관리 | 🟢 완료 | UI: src/app/[lang]/orders/estimates/page.tsx, API: /api/trade/quotations/route.ts |
|  | 수주관리 | 🟢 완료 | UI: src/app/[lang]/orders/sales-orders/page.tsx, API: /api/trade/sales-orders/route.ts |
|  | 출하관리 | 🟢 완료 | UI: src/app/[lang]/orders/shipments/page.tsx, API: /api/warehouse/shipments/route.ts |
|  | 반품관리 | 🟢 완료 | UI: src/app/[lang]/orders/returns/page.tsx, API: /api/sales/returns/route.ts |
|  | 구매관리 | 🟢 완료 | UI: src/app/[lang]/orders/purchase-orders/page.tsx, API: /api/scm/purchase-orders/route.ts |
|  | 발주관리 | 🟢 완료 | UI: src/app/[lang]/orders/request/page.tsx, API: /api/trade/purchase-requests/route.ts |
|  | 입고관리 | 🟢 완료 | UI: src/app/[lang]/orders/inbound/page.tsx, API: /api/warehouse/inbound/route.ts |
|  | 검수관리 | 🟢 완료 | UI: src/app/[lang]/orders/inbound/inspect/page.tsx, API: /api/qms/inspections/route.ts |
|  | 외주관리 | ⚪ 대기 | 외주처 발주 및 공정 위탁 관리 (대기) |
|  | 외주정산 | ⚪ 대기 | 외주 가공비 정산 및 마감 (대기) |
|  | 생산계획 | 🟢 완료 | UI: src/app/[lang]/production/mps/page.tsx, API: /api/production/mps/route.ts |
|  | 생산지시 | 🟢 완료 | UI: src/app/[lang]/production/[[...slug]]/page.tsx, API: /api/production/orders/route.ts |
|  | 공정관리 | 🟢 완료 | UI: src/app/[lang]/production/routing/page.tsx, API: /api/production/routing/route.ts |
|  | 작업실적 | 🟢 완료 | UI: src/app/[lang]/production/[[...slug]]/page.tsx, API: /api/production/complete/route.ts |
|  | 설비관리 | 🟢 완료 | UI: src/app/[lang]/production/equipment/page.tsx, API: /api/production/pm/route.ts |
|  | 금형관리 | 🟢 완료 | UI: src/app/[lang]/production/equipment/page.tsx, API: /api/production/pm/route.ts (설비/금형 통합) |
|  | 재고관리 | 🟢 완료 | UI: src/app/[lang]/warehouse/transactions/page.tsx, API: /api/warehouse/transactions/route.ts |
|  | 재고실사 | 🟢 완료 | UI: src/app/[lang]/orders/inventory-audit/page.tsx, API: /api/warehouse/audit/route.ts |
|  | 창고관리 | 🟢 완료 | UI: src/app/[lang]/warehouse/lists/master/page.tsx, API: /api/warehouse/lists/route.ts |
|  | 루트추적 | 🟢 완료 | UI: src/app/[lang]/production/shadow-tracker/page.tsx, API: /api/production/shadow-tracker/route.ts |
|  | 품질검사 | 🟢 완료 | UI: src/app/[lang]/production/qc/page.tsx, API: /api/qms/inspections/route.ts |
|  | 부적합 | 🟢 완료 | UI: src/app/[lang]/orders/quality-claims/page.tsx, API: /api/qms/ncrs/route.ts |
|  | 클레임 | 🟢 완료 | UI: src/app/[lang]/orders/quality-claims/page.tsx, API: /api/qms/ncrs/route.ts (부적합/클레임 통합) |
| **회계 및 세무** | 원가관리 | 🟢 완료 | UI: src/app/[lang]/finance/analytics/page.tsx, API: /api/finance/statements/route.ts |
|  | 표준원가 | ⚪ 대기 | 표준 원가 시뮬레이션 및 차이 분석 (대기) |
|  | 실제원가 | ⚪ 대기 | 실제 배부 원가 계산 (대기) |
|  | 회계전표 | 🟢 완료 | UI: src/app/[lang]/finance/journal-entries/page.tsx, API: /api/finance/journal-entries/route.ts |
|  | 매출채권 | 🟢 완료 | UI: src/app/[lang]/finance/aging/page.tsx, API: /api/finance/aging/route.ts |
|  | 매입채무 | 🟢 완료 | UI: src/app/[lang]/finance/aging/page.tsx, API: /api/finance/ledger/route.ts |
|  | 자금관리 | 🟢 완료 | UI: src/app/[lang]/finance/treasury/page.tsx, API: /api/finance/treasury/route.ts |
|  | 예산관리 | 🟢 완료 | UI: src/app/[lang]/finance/budget/page.tsx, API: /api/finance/budget/route.ts |
|  | 고정자산 | 🟢 완료 | UI: src/app/[lang]/finance/fixed-assets/page.tsx, API: /api/finance/fixed-assets/route.ts |
|  | 계산서 | 🟢 완료 | UI: src/app/[lang]/finance/tax-finance/page.tsx, API: /api/finance/tax/route.ts |
|  | 부가세 | 🟢 완료 | UI: src/app/[lang]/finance/vat/page.tsx, API: /api/finance/vat/route.ts |
|  | 원천세 | ⚪ 대기 | 원천징수세액 신고 관리 (대기) |
|  | 법인카드 | 🟢 완료 | UI: src/app/[lang]/finance/cards/page.tsx, API: /api/finance/cards/manual/route.ts |
|  | 경비정산 | 🟢 완료 | UI: src/app/[lang]/finance/expenses/page.tsx, API: /api/finance/expenses/route.ts |
| **인사 및 급여** | 급여관리 | 🟢 완료 | UI: src/app/[lang]/hr/page.tsx, API: /api/hr/payroll/route.ts |
|  | 4대보험 | 🟢 완료 | UI: src/app/[lang]/hr/insurances/page.tsx, API: /api/hr/insurances/route.ts |
|  | 근태관리 | 🟢 완료 | UI: src/app/[lang]/hr/page.tsx, API: /api/hr/attendance/route.ts |
|  | 연차관리 | 🟢 완료 | UI: src/app/[lang]/hr/page.tsx, API: /api/hr/leaves/route.ts |
|  | 인사평가 | 🟢 완료 | UI: src/app/[lang]/hr/evaluation/page.tsx, API: /api/hr/evaluation/route.ts |
|  | 채용관리 | 🟢 완료 | UI: src/app/[lang]/hr/recruiting/page.tsx, API: /api/apply/route.ts |
|  | 교육관리 | 🟢 완료 | UI: src/app/[lang]/hr/page.tsx, API: /api/hr/training/route.ts |
| **협업 및 공통** | 전자결재 | 🟢 완료 | UI: src/app/[lang]/approval/page.tsx, API: /api/approval/docs/route.ts |
|  | 게시판 | 🟢 완료 | UI: src/app/[lang]/board/notice/page.tsx, API: /api/board/notice/route.ts |
|  | 일정관리 | 🟢 완료 | UI: src/app/[lang]/collaboration/page.tsx, API: /api/collaboration/calendar/route.ts |
|  | 회의실 | 🟢 완료 | UI: src/app/[lang]/meetings/page.tsx, API: /api/collaboration/meetings/route.ts |
|  | 차량관리 | ⚪ 대기 | 법인 차량 배차 및 운행 일지 (대기) |
|  | 문서관리 | 🟢 완료 | UI: src/app/[lang]/collaboration/assets/page.tsx, API: /api/assets/upload-url/route.ts |
|  | 계약관리 | 🟢 완료 | UI: src/app/[lang]/hr/contracts/page.tsx, API: /api/hr/contracts/route.ts |
|  | 프로젝트 | 🟢 완료 | UI: src/app/[lang]/hr/wbs-timesheet/page.tsx, API: /api/collaboration/tasks/route.ts |
|  | WBS | 🟢 완료 | UI: src/app/[lang]/hr/wbs-timesheet/page.tsx, API: /api/collaboration/tasks/route.ts |
|  | 공수관리 | 🟢 완료 | UI: src/app/[lang]/hr/wbs-timesheet/page.tsx, API: /api/hr/timesheet/route.ts |
|  | 헬프데스크 | 🟢 완료 | UI: src/app/[lang]/support/page.tsx, API: /api/support/tickets/route.ts |
|  | AS관리 | ⚪ 대기 | 고객 제품 AS 접수 및 처리 (대기) |
|  | 서비스 | ⚪ 대기 | 고객 서비스 관리 (대기) |
|  | 렌탈관리 | ⚪ 대기 | 자산 렌탈 및 대여 관리 (대기) |
|  | 리스관리 | ⚪ 대기 | 금융 리스 관리 (대기) |
| **무역 및 연동** | 수출관리 | 🟢 완료 | UI: src/app/[lang]/orders/trade-docs/page.tsx, API: /api/trade/documents/route.ts |
|  | 수입관리 | ⚪ 대기 | 수입 L/C 개설 및 입항 관리 (대기) |
|  | LC관리 | 🟢 완료 | UI: src/app/[lang]/orders/trade-docs/lc/page.tsx, API: /api/trade/letters-of-credit/route.ts |
|  | 선적관리 | 🟢 완료 | UI: src/app/[lang]/orders/trade-docs/page.tsx, API: /api/trade/documents/route.ts |
|  | 통관관리 | 🟢 완료 | UI: src/app/[lang]/orders/trade-docs/page.tsx, API: /api/external-apis/customs/route.ts |
|  | 환율관리 | 🟢 완료 | UI: src/app/[lang]/finance/bank/page.tsx, API: /api/external-apis/exchange-rate/route.ts |
|  | 바코드 | 🟢 완료 | UI: src/app/[lang]/warehouse/barcode/page.tsx, API: /api/warehouse/barcode/route.ts |
|  | 시리얼 | ⚪ 대기 | 개별 제품 시리얼 번호 추적 (대기) |
|  | POS연동 | ⚪ 대기 | 오프라인 POS 단말기 연동 (대기) |
|  | 쇼핑몰 | ⚪ 대기 | 외부 쇼핑몰 주문 자동 수집 (대기) |
|  | EDI연동 | 🟢 완료 | UI: src/app/[lang]/orders/edi/page.tsx, API: /api/scm/edi/documents/route.ts |
| **시스템 관리** | 그룹웨어 | 🟢 완료 | UI: src/app/[lang]/dashboard/page.tsx, API: /api/dashboard/stats/route.ts |
|  | 메신저 | 🟢 완료 | UI: src/app/[lang]/collaboration/page.tsx, API: /api/collaboration/messenger/send/route.ts |
|  | 조직도 | 🟢 완료 | UI: src/app/[lang]/staff/page.tsx, API: /api/companies/branches/route.ts |
|  | 권한관리 | 🟢 완료 | UI: src/app/[lang]/settings/page.tsx, API: /api/settings/rank-permissions/route.ts |
|  | 감사로그 | 🟢 완료 | UI: src/app/[lang]/settings/audit-logs/page.tsx, API: /api/audit/access-logs/route.ts |
|  | 백업관리 | 🟢 완료 | UI: src/app/[lang]/settings/backups/page.tsx, API: /api/settings/backups/route.ts |
|  | 대시보드 | 🟢 완료 | UI: src/app/[lang]/dashboard/page.tsx, API: /api/dashboard/stats/route.ts |
|  | 경영지표 | 🟢 완료 | UI: src/app/[lang]/(dashboard)/analytics/page.tsx, API: /api/analytics/bi/route.ts |
|  | 매출분석 | 🟢 완료 | UI: src/app/[lang]/(dashboard)/analytics/page.tsx, API: /api/sales/report/route.ts |
|  | 손익분석 | 🟢 완료 | UI: src/app/[lang]/finance/analytics/page.tsx, API: /api/finance/statements/route.ts |
|  | ABC분석 | 🟢 완료 | UI: src/app/[lang]/warehouse/abc-xyz/page.tsx, API: /api/analytics/abc/route.ts |
|  | 수요예측 | ⚪ 대기 | AI 기반 판매 수요 예측 (대기) |
|  | MRP | 🟢 완료 | UI: src/app/[lang]/production/mrp/page.tsx, API: /api/production/mrp-calculate/route.ts |
|  | MPS | 🟢 완료 | UI: src/app/[lang]/production/mps/page.tsx, API: /api/production/mps/route.ts |
|  | CRP | ⚪ 대기 | 소요 자원 부하 계획 (대기) |
|  | 도면관리 | ⚪ 대기 | 캐드 도면 형상 관리 (대기) |
|  | ECO관리 | ⚪ 대기 | 설계 변경 오더 관리 (대기) |
|  | 샘플관리 | ⚪ 대기 | 영업 샘플 출고 관리 (대기) |
|  | 성적서 | 🟢 완료 | UI: src/app/[lang]/production/qc/page.tsx, API: /api/qms/coa/route.ts |
|  | 인증관리 | ⚪ 대기 | ISO 및 품질 인증 관리 (대기) |
|  | 환경안전 | ⚪ 대기 | ESG 및 환경 안전 관리 (대기) |
|  | 산업안전 | ⚪ 대기 | 중대재해 예방 및 산업안전 (대기) |
|  | 교대관리 | 🟢 완료 | UI: src/app/[lang]/production/shifts/page.tsx, API: /api/production/shifts-sync/route.ts |

---

## 🗺️ 3. 향후 개발 확장 가이드 (Roadmap Guide)

1. **물류 완성 (우선순위 1)**: 수주/발주 확정 데이터 ➡️ 출하/입고/검수 모듈로 데이터가 흘러가도록 스키마를 유기적으로 연결합니다.
2. **제조 MES 안착 (우선순위 2)**: 생산지시 결과를 기반으로 공정관리 및 작업실적 블록을 구축하고 설비 관리를 연동합니다.
3. **지능형 분석 (우선순위 3)**: 누적된 회계 전표 및 영업 매출 데이터를 결합하여 손익분석, ABC분석, MRP 수요예측 알고리즘을 가동합니다.

---
*연관 허브: [[ERP_로드맵]]*
