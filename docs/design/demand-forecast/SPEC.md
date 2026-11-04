# 수요예측 — SPEC
## 1. 계산 (순수 `src/lib/forecast/*`)
월별 수요 = 확정 수주 수량(취소 제외, KST 월). 방법: MA(3)·WMA(3: .5/.3/.2)·SES(α 0.3)·계절(12개월 이상일 때 월 지수). 백테스트: 최근 6개월 롤링 MAPE, 최소 방법 채택, 이력 < 3개월이면 "데이터 부족".
## 2. 데이터
`Companies/{cc}/ForecastRuns/{YYYYMM}`: `{generated_at, items:[{item_id, method, mape, forecast:[{month, qty}], history_months}]}` 스냅샷.
## 3. API
POST `/api/production/forecast/run`(월 1회 수동/크론), GET `…/runs/{YYYYMM}`, POST `…/to-mps`(선택 품목을 MPS 초안으로 — 기존 MPS 생성 서비스 호출, 상태 DRAFT).
## 4. 시험
각 방법 수치 벡터, MAPE·0 나눗셈(실적 0 월 제외), 데이터 부족 처리, MPS 초안만 생성(확정 0).

## 공통
상태 변경은 `/api/*` + firebase-admin 트랜잭션·zod·`verifyUser`·모듈 게이트·권한·지점 스코프·감사로그·KST, 화면 `t()`(ko.json 만), 파일 ≤199줄, 금액 `원`.
