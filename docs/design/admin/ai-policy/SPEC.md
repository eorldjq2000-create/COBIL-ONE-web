# F8 AI 사용 정책 편집 — SPEC
## 1. 데이터
`Companies/{cc}/Settings/ai_policy`: 기존 `daily_token_cap_per_user` 유지 + `allowed_models:string[]`, `max_input_chars:number`(기본 8,000), `monthly_company_cap?`. 전역 기본 `SystemConfig/AiPolicyDefaults`.
## 2. 고객앱 변경
- `dailyCap.ts`: 사용량 문서(`AiUsage/{cc}_{uid}_{YYYYMMDD}`)를 **트랜잭션 안에서 읽고 → 한도 비교 → 차감**(예약 차감 후 실제 토큰으로 정산). 정책 읽기 실패 시 429 `AI_POLICY_UNAVAILABLE`.
- `ai/advanced`·`summarize`·`ai/scrape`: 입력 길이 상한 검사(413 `AI_INPUT_TOO_LONG`), 허용 모델 검사.
## 3. 관리자
회사 360·회사 상세에 "AI 정책" 카드: 일일/월 한도, 모델 체크박스, 입력 상한, 오늘 사용량. 전역 기본값 화면.
## 4. 시험
동시 10건 한도 초과 0(엄격 tx 목), 경계(한도 정확히 도달), 0=무제한, 읽기 실패 거부, 입력 상한.

## 공통
- 경로는 MERGE-ADMIN 이후 `apps/admin/src/...`. 인증 `verifyAdmin` + MFA 세션. 쓰기 API 는 zod·`AdminLogs` 감사(비밀 마지막 4자리)·레이트리밋·공통 오류 응답.
- 관리자 앱 i18n 없음. 고객앱에 화면이 생기면 `t()` + ko.json 만(D3). 파일 ≤199줄.
