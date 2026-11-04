# 원가관리 — SPEC
## 1. 입력 출처
| 요소 | 출처 |
|---|---|
| 자재 표준 단가 | 품목 마스터 표준단가 필드(없으면 추가) — 없으면 최근 입고 단가 |
| 자재 실제 단가 | 이동평균(`src/app/api/inventory/valuation/moving-average`) 출고 시점 단가 |
| BOM | `src/app/api/production/bom`(materials: qty·unit) |
| 공정 시간 | 라우팅 단계 표준 시간(필드 없으면 추가 — open), 실적 실제 시간(라우팅 실적 기록) |
| 임률 | 회사 설정 `CostSettings.labor_rate_per_hour`(공정별 덮어쓰기) |
| 간접비 | 월 전표에서 제조간접비 계정 집계(계정 지정은 설정) → 배부 기준(직접노무시간) |
## 2. 데이터
`Companies/{cc}/CostSettings/default`, `StandardCosts/{item_id}_{version}`(버전·적용일, 구성 내역), `CostRuns/{YYYYMM}`(월 실행 스냅샷: 생산지시별 실제원가·차이, 입력 해시) — 확정 후 불변, 재계산은 새 run.
## 3. 계산 (순수 함수 `src/lib/costing/*`)
`standardCost(item)`(BOM 재귀 — 반제품 포함, 순환 감지), `actualCost(order, month)`, `variances(std, act)`(가격차이 = (실제단가−표준단가)×실제수량, 수량차이 = (실제수량−표준수량)×표준단가 등 표준 공식). 원 단위 절사 규칙 고정.
## 4. API
GET/PUT `/api/costing/settings`, POST `/api/costing/standard/recalc`(전 제품), GET `/api/costing/standard/{item}`, POST `/api/costing/runs/{YYYYMM}`(월 마감 잠금 이후만), GET `/api/costing/runs/{YYYYMM}`.
## 5. 화면
생산 > 원가: 설정(임률·간접비 계정·배부 기준), 표준원가 표(제품별 펼침), 월 실제원가·차이 리포트(엑셀 내보내기).
## 6. 시험
BOM 재귀·순환, 차이 공식 4종, 월 경계, 스냅샷 불변, 입력 해시 같으면 결과 동일.

## 공통
상태 변경은 `/api/*` + firebase-admin 트랜잭션, `verifyUser` + 모듈 구독 게이트 + 권한(`canWriteFinance` 등 기존 키), 지점 스코프, 감사 `auditLogger`, KST, `apiError`, 화면 문구 `t()`(ko.json 만), 파일 ≤199줄, 금액 `원`.
