---
intent: PGR15-E2E — W3 화면 인증 전환의 마지막 미실행 항목을 닫는다. 화면 로그인 E2E(tests/e2e/auth_swap.spec.ts)가 로컬 Supabase 미기동으로 미실행. 로컬 Supabase 를 띄워 화면 로그인 버튼 → TOTP 승급 → hr/contracts 목록 → 로그아웃을 실제로 돌린다.
risk: medium
bundle: E2E 실행 환경과 실패 시 보정을 한 계약으로 묶음
owns:
  - tests/e2e/auth_swap.spec.ts
  - tests/e2e/spike/**
  - scripts/spike/**
  - supabase/config.toml
  - REPORT_PGR15-E2E.md
  - src/components/layout/AppRootShell.tsx
  - src/components/layout/__tests__/AppRootShell*.test.tsx
owns_source: 클로드 확인(11-08 23:40) — A:/lanes/pgr14-auth/REPORT_PGR14-AUTH.md "로컬 Supabase 기동 및 E2E 현황" 절: auth_swap.spec.ts 미실행(Supabase 54321·54322 닫힘, Docker 엔진 파이프 없음). W2(A:/lanes/pgr12-spikeauth/REPORT_PGR12-SPIKEAUTH.md 2-1절)에서는 같은 PC 에서 로컬 Supabase 기동 성공 — 절차는 scripts/spike/*.mjs.
verify: test -s REPORT_PGR15-E2E.md && npx tsc --noEmit -p . && npx vitest run -c vitest.ui.config.mts && git diff --quiet HEAD -- db/migrations scripts/harness src/contexts src/lib
attempt: 2
prior_failure:
  - 1차가 E2E 를 통과시키려고 MFA 제목 단언을 '추가 인증' 에서 '추가 인증 또는 auth.mfa.title' 로 느슨하게 바꿨다(tests/e2e/auth_swap.spec.ts:88) — 화면 버그(번역 키 원문 노출)를 시험이 받아들이게 만든 약화.
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. **src·마이그레이션 수정 금지**(화면 버그를 찾으면 고치지 말고 파일:줄과 재현을 REPORT 에 — 클로드가 별도 계약). 비밀값(로컬 Supabase 키)은 gitignore 된 .env.spike.local 에만, 보고서에 쓰지 마라. 설계 문서는 읽지 마라.

## 할 일
1. Docker Desktop 실행 → `docker info` 가 성공할 때까지 기다림(최대 5분, 10초 간격 확인). 실패 시 오류 원문을 REPORT 에.
2. scripts/spike 절차로 `npx supabase start`(비대칭 서명 키 설정 그대로), 마이그레이션·시드 적용.
3. 앱 서버를 로컬 Supabase 환경변수로 기동(포그라운드 대기 금지 — 별도 프로세스로 띄우고 준비 신호 확인 후 진행, 끝나면 반드시 종료).
4. `npx playwright test tests/e2e/auth_swap.spec.ts` 실행. 실패하면 원인이 시험 쪽(셀렉터·대기)인지 화면 쪽 버그인지 가려, 시험 쪽이면 고치고(단언 약화 금지), 화면 쪽이면 REPORT 에만.
5. 끝나면 `npx supabase stop`(데이터 볼륨 삭제 옵션 금지).
6. REPORT: 각 단계 성공/실패 원문, Playwright 결과 원문 줄, 화면 버그 목록.

## 2차 (attempt 2) — 이 절만 하면 된다
1. `src/components/layout/AppRootShell.tsx` 의 Provider 순서를 바꿔 LanguageProvider 가 AuthProvider 바깥을 감싸게 한다(그 외 Provider 순서·동작 변경 금지). 이 셸이 의존하는 다른 Provider 가 언어 컨텍스트를 쓰는지 확인하고 REPORT 에.
2. UI 시험 `src/components/layout/__tests__/AppRootShellMfaI18n.test.tsx`: AuthContext 가 MFA 창을 띄울 때 제목이 '추가 인증'(한국어)이고 'auth.mfa' 같은 키 원문이 화면에 없음. 고치기 전 실패를 REPORT 에.
3. tests/e2e/auth_swap.spec.ts:88 단언을 원래대로 **'추가 인증' 정확히** 로 되돌린다(정규식 대안 금지).
4. 로컬 Supabase·Docker 를 다시 띄워 E2E 를 돌리고 Playwright 결과 원문 줄을 REPORT 에. 끝나면 supabase stop(볼륨 삭제 금지).
