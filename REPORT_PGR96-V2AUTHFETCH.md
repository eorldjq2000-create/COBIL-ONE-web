# REPORT: PGR96-V2AUTHFETCH — v2 인증 fetch 공통 함수

## 1. 개요 및 변경 범위

- **Intent**: v2 API 호출 시 Authorization 헤더를 누락하여 401이 발생하는 문제를 방지하고, 향후 호출부 교체(PGR97A~D) 시 한 단어 교체만으로 Supabase access token을 Bearer 헤더에 부착할 수 있는 `v2AuthFetch` 공통 함수 구현.
- **수정/추가 파일 (owns 목록 준수)**:
  - `src/lib/v2/authFetch.ts` (신규)
  - `src/lib/v2/authFetch.test.ts` (신규)
  - `REPORT_PGR96-V2AUTHFETCH.md` (신규)

---

## 2. §0 TDD 선행 실패 검증 (Red Phase)

`src/lib/v2/authFetch.ts` 구현 전, `src/lib/v2/authFetch.test.ts`를 작성하고 테스트를 실행하여 실패함을 확인:

- **실행 명령**: `npx vitest run src/lib/v2/authFetch.test.ts`
- **종료 코드**: 1
- **실패 로그 요약**:
```
 RUN  v4.1.12 A:/lanes/pgr96-v2authfetch

 ❯ src/lib/v2/authFetch.test.ts (0 test)

⎯⎯⎯⎯⎯⎯ Failed Suites 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/lib/v2/authFetch.test.ts [ src/lib/v2/authFetch.test.ts ]
Error: Cannot find module './authFetch' imported from A:/lanes/pgr96-v2authfetch/src/lib/v2/authFetch.test.ts
 ❯ src/lib/v2/authFetch.test.ts:3:1
      1| import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
      2| import { setAuthProviderForTest } from './auth';
      3| import { v2AuthFetch } from './authFetch';
       | ^

 Test Files  1 failed (1)
      Tests  no tests
```

---

## 3. §1 구현 내역 (Green Phase)

- `src/lib/v2/authFetch.ts`:
  - `hasAuthorization`: `Headers` 인스턴스, `[string, string][]` 배열, `Record<string, string>` 객체 형태의 모든 헤더에 대해 대소문자 무관 'authorization' 존재 여부 판별.
  - `withAuthorization`: 원본 불변성을 유지하며 `Authorization: Bearer <token>` 헤더를 올바르게 합성.
  - `v2AuthFetch`: 호출부에서 Response를 직접 다룰 수 있도록 `Response`를 그대로 반환. 기설정된 Authorization이 있으면 그대로 통과, 세션 토큰이 없거나 `getAccessToken()` 에러 시 원본 인자 그대로 fetch 호출, 유효 토큰 존재 시 Authorization 헤더를 덧붙여 호출.
- `src/lib/v2/authFetch.test.ts`: A1~A8 시나리오 완벽 검증.

---

## 4. verify 명령별 실행 결과

| 검증 단계 | 명령 | 결과 | 상세 내용 |
|---|---|---|---|
| 타입 검사 | `npx tsc --noEmit -p .` | **PASS (exit 0)** | 오류 0건 |
| Vitest (단위) | `npx vitest run src/lib/v2/authFetch.test.ts` | **PASS (exit 0)** | 8 passed (8) |
| Vitest (UI jsdom) | `npx vitest run -c vitest.ui.config.mts src/lib/v2/authFetch.test.ts` | **PASS (exit 0)** | 8 passed (8) |
| 라인 가드 | `node scripts/harness/line-guard.mjs` | **PASS (exit 0)** | 200줄 초과 파일 개수: 0 (기준선: 0) |
| 직접 Fetch 래칫 | `node scripts/harness/direct-fetch-ratchet.mjs` | **PASS (exit 0)** | 118개 (기준선 129개 이하 통과) |
| 클라이언트 시크릿 가드 | `node scripts/harness/client-secret-guard.mjs` | **PASS (exit 0)** | 환경변수 및 콘솔 로그 보안 검사 통과 |
| Lint | `npm run lint` | **PASS (exit 0)** | errors=0 warnings=220 |
