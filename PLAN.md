---
intent: PGR12-SPIKEAUTH(W2) — 화면 로그인을 Firebase 에서 Supabase 로 바꾸기 전에, 로컬 Supabase(Docker) 위에서 "로그인 → JWT → 지점 선택 → hr/contracts 목록 → 저장 → 토큰 갱신 → 재호출" 한 경로가 실제로 관통되는지 시험하고, 막히는 지점을 전부 목록화한다. 가장 비싼 재작업 위험(인증 교체가 화면 수십 개를 흔듦)을 앞당겨 확인하는 스파이크. 화면 코드는 바꾸지 않는다.
risk: medium
bundle: 스파이크 한 건 — 측정·시험 인프라만 만들고 화면 코드는 다음 계약(W3)
owns:
  - supabase/**
  - tests/e2e/spike_auth.spec.ts
  - tests/e2e/spike/**
  - scripts/spike/**
  - REPORT_PGR12-SPIKEAUTH.md
owns_source: 클로드 확인(11-08 17:55) — v2 로그인 계층 src/lib/v2/auth.ts(getSession·signInWithPassword·signInWithOAuth)·src/lib/v2/supabase.ts(createClient, NEXT_PUBLIC_SUPABASE_URL·ANON_KEY), 서버 토큰 검증 src/server/auth/verifyAccessToken.ts(SUPABASE_JWKS_URL 또는 RS256 공개키, HS256 거부 — tests/pg/auth.test.ts). 시범 화면 src/app/[lang]/hr/contracts. Playwright 설정 playwright.config.ts·tests/e2e 존재. 저장소에 supabase/ 폴더 없음. Docker Desktop 설치됨(docker-desktop WSL 배포판 Stopped).
verify: test -s REPORT_PGR12-SPIKEAUTH.md && git diff --quiet HEAD -- src db/migrations scripts/harness scripts/db
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. **src·마이그레이션은 수정 금지**(스파이크는 측정·시험 인프라만). 비밀값(로컬 Supabase 가 출력하는 키 포함)을 보고서·커밋 대상 파일에 그대로 쓰지 마라 — 로컬 전용 `.env.spike.local`(gitignore 확인) 에만.
먼저 읽을 것: AGENTS.md §0·§2, C:/Users/cs376/.agents/skills/supabase-postgres-best-practices/SKILL.md, Supabase CLI 공식 문서(로컬 개발·JWT 서명 키·asymmetric signing keys) — 기억으로 쓰지 말고 문서 URL 을 보고서에.

## 할 일
1. Docker Desktop 기동 확인(안 떠 있으면 켜고 기다림). `npx supabase@latest init`(저장소에 supabase/ 생성) → 로컬 스택 기동. 실패하면 오류 원문을 보고서에 남기고 가능한 범위까지만.
2. **서명 방식 맞추기**: 서버는 HS256 을 거부한다(tests/pg/auth.test.ts). 로컬 Supabase Auth 가 비대칭(RS256/ES256) 서명 키로 토큰을 발급하게 설정하고(공식 문서 기준), 서버의 SUPABASE_JWKS_URL 을 로컬 JWKS 로 지정. 안 되면 그 사실과 대안을 보고서에.
3. 로컬 Supabase Postgres 에 우리 마이그레이션 0001~최신을 `scripts/db/migrate.mjs` 로 적용(연결 문자열만 바꿔서). 시드: 회사 1·지점 2·직원 2(지점 A 권한자, 회사 전체 권한자), Supabase Auth 사용자 2명과 연결.
4. `tests/e2e/spike_auth.spec.ts`(Playwright): ① supabase-js 로 비밀번호 로그인 → 세션 저장 ② 지점 A 선택 상태로 hr/contracts 화면 열기 → 목록 v2 요청이 Bearer 토큰·x-branch-id 로 나가고 200 ③ 계약 1건 저장 → Idempotency-Key 헤더 확인·201 ④ 토큰 만료(짧은 만료 설정 또는 강제) 후 재호출 시 자동 갱신 ⑤ 지점 A 직원이 지점 B 헤더로 요청 → 403. 화면 로그인 버튼이 아직 Firebase 라 화면 로그인은 막힐 것 — 그 경우 세션을 프로그램으로 넣고 진행하되 "화면이 막힌 지점"을 전부 기록.
5. **막힌 지점 목록**(가장 중요): 화면의 Firebase 의존(AuthProvider·apiClient·로그인 페이지 등) 파일:줄, 바꿔야 할 공통 계층 목록, 화면 개수 영향 추정, 카카오·네이버 로그인 가능 여부(로컬에서 확인 불가면 미확인).
6. REPORT_PGR12-SPIKEAUTH.md: 단계별 성공/실패와 원문, 막힌 지점 표, W3(인증 전환) 계약에 넣을 항목 목록. 끝나면 로컬 Supabase 는 `npx supabase stop`(데이터 볼륨 삭제 옵션 쓰지 마라).
