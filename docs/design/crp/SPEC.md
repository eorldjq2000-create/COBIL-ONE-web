# CRP — SPEC
## 1. 입력
라우팅 단계 표준시간(필드 없으면 COST-1 과 같은 필드 추가 결정 — open 공유), 작업장 = 라우팅 단계의 공정/설비, 가용 능력 = 교대표(`shifts`) 근무시간 × 설비 수 × 가동률(설정 기본 85%), 계획 = MPS 확정분 + 미완료 생산지시.
## 2. 계산 (순수 `src/lib/production/crp/*`)
`loadByBucket(plans, routings, bucket)` → `{workcenter, bucket, load_min, capacity_min, util}`; util > 100% 과부하. 반제품은 BOM 전개(MRP 전개 결과 재사용).
## 3. API
POST `/api/production/crp/run?from&to&bucket=WEEK|DAY` → `CrpRuns/{id}` 스냅샷, GET 결과, 설정 GET/PUT(가동률·작업장 매핑).
## 4. 시험
부하·능력 수치 벡터, 버킷 경계(KST 주 시작 월요일), 표준시간 없음 처리, 교대 없는 날 능력 0.

## 공통
상태 변경 `/api/*` + firebase-admin 트랜잭션·zod·`verifyUser`·모듈 게이트·권한·지점 스코프·감사로그·KST, 화면 `t()`(ko.json 만), 파일 ≤199줄, 금액 `원`.
