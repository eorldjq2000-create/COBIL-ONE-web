# F8 AI 사용 정책 편집 — PRD
## 왜
고객앱은 `Companies/{cc}/Settings/ai_policy.daily_token_cap_per_user`(기본 1,000, 0=무제한)를 읽지만(`src/lib/ai/dailyCap.ts`) 바꾸는 화면이 없다. 금고 검수: 입력 길이·비용 상한 없음(`ai/advanced`, `summarize`), 검사/차감 분리로 동시 요청이 한도를 넘음, 조회 실패 시 통과(fail-open).
## 범위
관리자: 회사별 일일 한도·허용 모델·입력 길이 상한 편집 + 전역 기본값. 고객앱: 한도 검사를 **원자적**(검사+차감 한 트랜잭션)·fail-closed 로.
## 성공 기준
동시 요청 10건이 한도를 1건도 넘지 않음(시험), 정책 읽기 실패 시 거부(기본값 적용 아님 — open: 사장님이 fail-open 원하면 변경).
