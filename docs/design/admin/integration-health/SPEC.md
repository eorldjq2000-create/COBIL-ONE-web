# F3 연동 상태 점검판 — SPEC

## 1. 공급자별 테스트 방법 (부작용 없는 조회만)
| 공급자 | 테스트 호출 | 성공 판정 |
|---|---|---|
| 팝빌 | 포인트 잔액/회원 상태 조회 | 응답 코드 정상 |
| CODEF | 토큰 발급(OAuth) | 토큰 수신 |
| EDI 중계 | 중계 `/v1/health`(HMAC 서명) — 없으면 `/v1/send` dry-run 지원 여부 확인 후 결정(open) | 200 |
| Gemini/OpenAI/Upstage | 모델 목록 조회 | 200 |
| DeepL | usage 조회 | 200 |
| 기상청 | 오늘 날짜 단기예보 1건 | 결과 1건 이상 |
| 택배 추적 | 테스트 송장(공급자 제공 샘플) | 200 |

## 2. 데이터
`IntegrationHealth/{provider}`: `{last_test_at, last_test_ok, last_test_code, last_ok_at, recent_failures:[{at, code, route}] (최근 20, 고객앱 실패 시 append)}`. 고객앱 쪽: 각 공급자 클라이언트의 실패 경로에서 `recordIntegrationFailure(provider, code, route)`(공통 헬퍼, 실패해도 본 요청에 영향 없음, 레이트리밋 1분 1회/공급자).
- firestore.rules: `IntegrationHealth` 관리자 읽기·서버 쓰기만 — **변경 목록에 추가**(단일 원본).

## 3. API
POST `/api/admin/integrations/{provider}/test` → `{ok, code, ms}` (레이트리밋 공급자당 1분 3회), GET `/api/admin/integrations/health` → 전체 요약.

## 4. 화면
F0 화면 각 섹션 카드에 "연결 테스트" 버튼 + 결과 배지 + 최근 실패 3건 펼침. 상단에 "문제 있는 연동 N개" 요약.

## 5. 시험
테스트 호출은 목으로(네트워크 금지), 비밀 미노출, 레이트리밋, 실패 기록 헬퍼가 본 요청 실패를 일으키지 않음.

## 공통
- 경로는 MERGE-ADMIN 이후 기준 `apps/admin/src/...`. 인증 `verifyAdmin`(슈퍼관리자/관리자 역할 — 기존 `apps/admin/src/lib/api-auth.ts`), MFA 확인된 세션만.
- 모든 쓰기 API: zod 검증, `AdminLogs` 감사 기록(누가·무엇을·전/후 — 비밀값은 마지막 4자리만), 레이트리밋 `checkRateLimit`, 오류는 공통 오류 응답(원문 노출 금지).
- 화면: 관리자 앱은 i18n 없음(한국어 고정). 파일 ≤199줄, 훅/컴포넌트 분리.
